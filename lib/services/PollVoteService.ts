import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { cacheDirectory, EncodingType, writeAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { app, db } from '@/lib/firebaseConfig';
import { pollSettingsService } from '@/lib/services/PollSettingsService';
import type { CommunityPollDraft, CommunityPollList, PollAction, PollKind, PollLifecycle } from '@/lib/types/polls';

/**
 * Poll votes and poll management for home-feed and Community polls. Every vote goes through the castPollVote Cloud
 * Function (functions/src/PollVoteService.ts on the website repo), which checks who may vote and when (scheduled and
 * closed polls refuse votes), keeps the totals, and only returns them when the poll's result policy allows. Creating,
 * listing, closing, archiving and exporting Community polls use the poll functions in PollLifecycleService.ts.
 * The app never writes votes or totals itself.
 */

export type FeedPollVote = { selectedOptionId: string; selectedOptionIds: string[]; counts: Record<string, number>; total: number; resultsHidden: boolean };
export type CommunityPollVote = { selectedIndexes: number[]; votes: number[]; total: number; resultsHidden: boolean };
/** Who picked what on a feed poll (author only, never anonymous): every option each voter chose. */
export type FeedPollResponse = { userId: string; userName: string; optionIds: string[] };
export type ConsultationPollVote = { questionVotes: Record<string, number[]>; voterCount: number; resultsHidden: boolean };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const numberRecord = (value: unknown): Record<string, number> =>
  (isRecord(value) ? Object.fromEntries(Object.entries(value).map(([key, count]) => [key, Number(count) || 0])) : {});

/** A readable message for a failed vote ("This poll has ended.", "Join this Community to vote in its polls.", …). */
export function pollVoteErrorMessage(error: unknown): string {
  const code = isRecord(error) && typeof error.code === 'string' ? error.code : '';
  const message = error instanceof Error ? error.message : '';
  if (code.endsWith('unauthenticated')) return 'Sign in to vote in polls.';
  if (message && !/^internal$/i.test(message)) return message;
  return 'Your vote could not be saved. Try again.';
}

class PollVoteService {
  private callable<Input, Output>(name: string) {
    return httpsCallable<Input, Output>(getFunctions(app), name);
  }

  /** Votes on a feed poll. On a multiple-choice poll each call turns that option on or off. */
  public async castFeed(postId: string, optionId: string): Promise<FeedPollVote> {
    const { data } = await this.callable<Record<string, unknown>, Record<string, unknown>>('castPollVote')({ kind: 'feed', pollId: postId, optionId });
    const selectedOptionId = typeof data.selectedOptionId === 'string' ? data.selectedOptionId : optionId;
    return {
      selectedOptionId,
      selectedOptionIds: Array.isArray(data.selectedOptionIds) ? data.selectedOptionIds.map(String) : [selectedOptionId],
      counts: numberRecord(data.counts),
      total: typeof data.total === 'number' ? data.total : 0,
      resultsHidden: data.resultsHidden === true,
    };
  }

  public async castCommunity(pollId: string, optionIndex: number): Promise<CommunityPollVote> {
    const { data } = await this.callable<Record<string, unknown>, Record<string, unknown>>('castPollVote')({ kind: 'community', pollId, optionIndex });
    return {
      selectedIndexes: Array.isArray(data.selectedIndexes) ? data.selectedIndexes.map(Number) : [],
      votes: Array.isArray(data.votes) ? data.votes.map(Number) : [],
      total: typeof data.total === 'number' ? data.total : 0,
      resultsHidden: data.resultsHidden === true,
    };
  }

  /** Submits every answer of a consultation at once (final once accepted). Research consultations need consent. */
  public async castConsultation(pollId: string, answers: Record<string, number[]>, consent: boolean): Promise<ConsultationPollVote> {
    const { data } = await this.callable<Record<string, unknown>, Record<string, unknown>>('castPollVote')({ kind: 'consultation', pollId, answers, consent });
    const questionVotes = isRecord(data.questionVotes)
      ? Object.fromEntries(Object.entries(data.questionVotes).map(([key, votes]) => [key, Array.isArray(votes) ? votes.map(Number) : []]))
      : {};
    return { questionVotes, voterCount: typeof data.voterCount === 'number' ? data.voterCount : 0, resultsHidden: data.resultsHidden === true };
  }

  /** The viewer's own answers on a feed poll (empty: not voted, or they could not be read). */
  public async loadOwnFeedVotes(postId: string, viewerId: string): Promise<string[]> {
    try {
      const response = await getDoc(doc(db, 'feedPosts', postId, 'pollResponses', viewerId));
      const data = response.data();
      if (Array.isArray(data?.optionIds)) return data.optionIds.filter((id: unknown): id is string => typeof id === 'string');
      return typeof data?.optionId === 'string' ? [data.optionId] : [];
    } catch (error: unknown) {
      console.error('[PollVoteService.loadOwnFeedVotes] Error:', error);
      return [];
    }
  }

  /**
   * The author's view of who voted for what (firestore.rules allow it only for the author of a non-anonymous poll).
   * Multiple-choice answers list every option the voter picked; legacy voter maps on older posts are included.
   */
  public async loadFeedResponses(postId: string, legacyVotes: Record<string, string> = {}): Promise<FeedPollResponse[]> {
    const choices = await this.loadFeedChoices(postId, legacyVotes);
    const voterIds = [...choices.keys()].slice(0, 200);
    const names = await Promise.all(voterIds.map(async (voterId) => {
      try {
        const user = await getDoc(doc(db, 'users', voterId));
        const userName = user.data()?.userName;
        return typeof userName === 'string' ? userName : '';
      } catch {
        return '';
      }
    }));
    return voterIds.map((voterId, index) => ({ userId: voterId, userName: names[index], optionIds: choices.get(voterId) ?? [] }));
  }

  /** Each voter's chosen option ids, without their names. Same access as loadFeedResponses. */
  public async loadFeedChoices(postId: string, legacyVotes: Record<string, string> = {}): Promise<Map<string, string[]>> {
    const snapshot = await getDocs(query(collection(db, 'feedPosts', postId, 'pollResponses'), limit(500)));
    const choices = new Map<string, string[]>(Object.entries(legacyVotes).map(([voterId, optionId]) => [voterId, [optionId]]));
    for (const response of snapshot.docs) {
      const data = response.data();
      const ids = Array.isArray(data.optionIds) ? data.optionIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
        : typeof data.optionId === 'string' && data.optionId ? [data.optionId] : [];
      if (ids.length) choices.set(response.id, ids);
    }
    return choices;
  }

  /** The viewer's own answer on a single-choice feed poll (null: not voted). */
  public async loadOwnFeedVote(postId: string, viewerId: string): Promise<string | null> {
    return (await this.loadOwnFeedVotes(postId, viewerId))[0] ?? null;
  }

  /**
   * Totals of a feed poll whose results are released later ("after voting" / "at close"). The rules allow reading the
   * private totals only once the viewer may see them; null otherwise.
   */
  public async loadFeedResults(postId: string): Promise<{ counts: Record<string, number>; total: number } | null> {
    try {
      const snapshot = await getDoc(doc(db, 'feedPosts', postId, 'pollResults', 'totals'));
      if (!snapshot.exists()) return null;
      const data = snapshot.data();
      return { counts: numberRecord(data.counts), total: typeof data.total === 'number' ? data.total : 0 };
    } catch {
      return null;
    }
  }

  /** Community polls with result release, anonymity and audience already applied for the signed-in viewer. */
  public async listCommunityPolls(communityId: string): Promise<CommunityPollList> {
    const { data } = await this.callable<{ communityId: string }, CommunityPollList>('listCommunityPolls')({ communityId });
    return { items: Array.isArray(data.items) ? data.items : [], canCreate: data.canCreate === true, eventChoices: Array.isArray(data.eventChoices) ? data.eventChoices : [] };
  }

  public async createCommunityPoll(communityId: string, draft: CommunityPollDraft): Promise<string> {
    const settings = pollSettingsService.payload(draft.settings);
    const { data } = await this.callable<Record<string, unknown>, { id: string }>('createCommunityPoll')({
      communityId,
      question: draft.question.trim(),
      pollType: draft.pollType,
      options: draft.pollType === 'single' ? draft.options.map((option) => option.trim()).filter(Boolean) : [],
      questions: draft.pollType === 'consultation'
        ? draft.questions.map((question) => ({ text: question.text.trim(), allowMultiple: question.allowMultiple, options: question.options.map((option) => option.trim()).filter(Boolean) }))
        : [],
      ...settings,
      allowMultiple: draft.pollType === 'single' && settings.allowMultiple,
      audience: draft.audience,
      audienceEventId: draft.audience === 'event' ? draft.audienceEventId : null,
      research: draft.pollType === 'consultation' ? draft.research : { enabled: false, consentText: '', breakdownQuestionId: null },
      template: draft.template,
    });
    return data.id;
  }

  /** Close now, archive or restore a poll (its creator, Community staff or a site admin). */
  public async manage(kind: PollKind, pollId: string, action: PollAction): Promise<PollLifecycle> {
    const { data } = await this.callable<{ kind: PollKind; pollId: string; action: PollAction }, { lifecycle: PollLifecycle }>('managePoll')({ kind, pollId, action });
    return data.lifecycle;
  }

  /** The creator's CSV of totals (spreadsheet formulas neutralised on the server), shared through the share sheet. */
  public async exportResults(kind: PollKind, pollId: string): Promise<void> {
    const { data } = await this.callable<{ kind: PollKind; pollId: string }, { filename: string; csv: string }>('exportPollResults')({ kind, pollId });
    if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
    const safeName = (data.filename || `poll-results-${pollId}.csv`).replace(/[^\w.\-]+/g, '_');
    const target = `${cacheDirectory ?? ''}${safeName}`;
    await writeAsStringAsync(target, `﻿${data.csv}`, { encoding: EncodingType.UTF8 });
    await Sharing.shareAsync(target, { mimeType: 'text/csv', dialogTitle: safeName, UTI: 'public.comma-separated-values-text' });
  }
}

export const pollVoteService = new PollVoteService();
