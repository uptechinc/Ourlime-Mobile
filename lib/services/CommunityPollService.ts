import { communityDataService } from './CommunityDataService';
import { pollVoteErrorMessage, pollVoteService } from './PollVoteService';
import type { CommunityPage, CommunityPoll } from '@/lib/types/community';
import type { CommunityPollDraft, CommunityPollView } from '@/lib/types/polls';

export type CreateCommunityPollInput = { communityId: string } & CommunityPollDraft;

/**
 * Community polls and consultations through the poll Cloud Functions (listCommunityPolls, createCommunityPoll,
 * castPollVote), the same as the website: result release, anonymity, audience and lifecycle are applied on the server.
 */
export class CommunityPollService {
  private static instance: CommunityPollService;
  /** The Community's events, for "people registered for an event" audiences (filled by the last fetchPolls). */
  private readonly eventChoices = new Map<string, { id: string; title: string }[]>();

  private constructor() {}

  public static getInstance(): CommunityPollService {
    if (!CommunityPollService.instance) CommunityPollService.instance = new CommunityPollService();
    return CommunityPollService.instance;
  }

  public async fetchPolls(communityId: string): Promise<CommunityPage<CommunityPoll>> {
    const list = await pollVoteService.listCommunityPolls(communityId);
    this.eventChoices.set(communityId, list.eventChoices);
    const items = list.items.map((poll) => this.toCommunityPoll(poll));
    return { items, nextCursor: null, hasMore: false, totalCount: items.length };
  }

  public eventChoicesFor(communityId: string): { id: string; title: string }[] {
    return this.eventChoices.get(communityId) ?? [];
  }

  public async createPoll(input: CreateCommunityPollInput): Promise<string> {
    try {
      return await pollVoteService.createCommunityPoll(input.communityId, input);
    } catch (error: unknown) {
      throw new Error(pollVoteErrorMessage(error));
    }
  }

  public async vote(_communityId: string, pollId: string, optionIndex: number): Promise<void> {
    try {
      await pollVoteService.castCommunity(pollId, optionIndex);
    } catch (error: unknown) {
      throw new Error(pollVoteErrorMessage(error));
    }
  }

  public async deletePoll(communityId: string, pollId: string): Promise<void> {
    await communityDataService.deletePoll(communityId, pollId);
  }

  private toCommunityPoll(poll: CommunityPollView): CommunityPoll {
    return {
      id: poll.id,
      communityId: poll.communityId,
      creatorId: poll.creatorId,
      question: poll.question,
      options: poll.options.map((option) => ({ id: option.id, text: option.text, voteCount: option.voteCount ?? 0, selectedByViewer: option.selectedByViewer })),
      createdAt: poll.createdAt,
      expiresAt: poll.closesAt ?? poll.createdAt,
      isExpired: poll.isExpired,
      totalVotes: poll.totalVotes,
      allowMultiple: poll.allowMultiple,
      responses: poll.responses,
      permissions: poll.permissions,
      pollType: poll.pollType,
      questions: poll.questions,
      opensAt: poll.opensAt,
      closesAt: poll.closesAt,
      lifecycle: poll.lifecycle,
      voterCount: poll.voterCount,
      resultsVisibility: poll.resultsVisibility,
      resultsVisible: poll.resultsVisible,
      anonymous: poll.anonymous,
      audience: poll.audience,
      audienceLabel: poll.audienceLabel,
      eligible: poll.eligible,
      ineligibleReason: poll.ineligibleReason,
      research: poll.research,
      hasResponded: poll.hasResponded,
      breakdown: poll.breakdown,
    };
  }
}

export const communityPollService = CommunityPollService.getInstance();
