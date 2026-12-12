import { collection, deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import { PollSettingsService } from './PollSettingsService';
import type { PollDraft, PollKind, PollSettingsDraft } from '@/lib/types/polls';

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const readString = (value: unknown): string => (typeof value === 'string' ? value : '');
const pad = (value: number): string => String(value).padStart(2, '0');

/**
 * Poll drafts in users/{uid}/pollDrafts (owner-only in firestore.rules), in the same shape the website writes, so a
 * draft started on one platform resumes on the other. The website keeps `settings.opensAt` as a local
 * "YYYY-MM-DDTHH:mm" value ('' = open immediately); this service converts it to and from a Date.
 */
export class PollDraftService {
  private static instance: PollDraftService;

  private constructor() {}

  public static getInstance(): PollDraftService {
    if (!PollDraftService.instance) PollDraftService.instance = new PollDraftService();
    return PollDraftService.instance;
  }

  public async list(uid: string, kind: PollKind, communityId = ''): Promise<PollDraft[]> {
    const snapshot = await getDocs(query(collection(db, 'users', uid, 'pollDrafts'), where('kind', '==', kind)));
    return snapshot.docs
      .map((entry) => this.read(entry.id, kind, entry.data()))
      .filter((draft) => kind === 'feed' || !communityId || draft.communityId === communityId)
      .sort((left, right) => right.updatedAt - left.updatedAt);
  }

  /** Creates or updates a draft and returns its id. */
  public async save(uid: string, draft: Omit<PollDraft, 'id' | 'updatedAt'>, draftId?: string | null): Promise<string> {
    const reference = draftId ? doc(db, 'users', uid, 'pollDrafts', draftId) : doc(collection(db, 'users', uid, 'pollDrafts'));
    await setDoc(reference, {
      kind: draft.kind,
      communityId: draft.communityId,
      question: draft.question.slice(0, 500),
      options: draft.options.slice(0, 10),
      settings: { ...draft.settings, opensAt: this.toLocalInput(draft.settings.opensAt) },
      pollType: draft.pollType,
      questions: draft.questions.slice(0, 10),
      research: draft.research,
      audience: draft.audience,
      audienceEventId: draft.audienceEventId,
      template: draft.template.slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    return reference.id;
  }

  public async remove(uid: string, draftId: string): Promise<void> {
    await deleteDoc(doc(db, 'users', uid, 'pollDrafts', draftId));
  }

  private read(id: string, kind: PollKind, data: Record<string, unknown>): PollDraft {
    const settings = isRecord(data.settings) ? data.settings : {};
    const research = isRecord(data.research) ? data.research : {};
    const policy = settings.resultsVisibility;
    const parsedSettings: PollSettingsDraft = {
      opensAt: this.fromLocalInput(readString(settings.opensAt)),
      durationHours: typeof settings.durationHours === 'number' ? settings.durationHours : PollSettingsService.DEFAULTS.durationHours,
      resultsVisibility: policy === 'after_vote' || policy === 'after_close' ? policy : 'always',
      anonymous: settings.anonymous === true,
      allowMultiple: settings.allowMultiple === true,
    };
    const updatedAt = data.updatedAt as { toMillis?: () => number } | undefined;
    return {
      id,
      kind,
      communityId: readString(data.communityId),
      question: readString(data.question),
      options: Array.isArray(data.options) ? data.options.map(String) : [],
      settings: parsedSettings,
      pollType: data.pollType === 'consultation' ? 'consultation' : 'single',
      questions: Array.isArray(data.questions)
        ? data.questions.filter(isRecord).map((question) => ({
          text: readString(question.text),
          allowMultiple: question.allowMultiple === true,
          options: Array.isArray(question.options) ? question.options.map(String) : [],
        }))
        : [],
      research: {
        enabled: research.enabled === true,
        consentText: readString(research.consentText),
        breakdownQuestionIndex: typeof research.breakdownQuestionIndex === 'number' ? research.breakdownQuestionIndex : null,
      },
      audience: data.audience === 'staff' || data.audience === 'event' ? data.audience : 'members',
      audienceEventId: readString(data.audienceEventId),
      template: readString(data.template),
      updatedAt: typeof updatedAt?.toMillis === 'function' ? updatedAt.toMillis() : 0,
    };
  }

  private toLocalInput(value: Date | null): string {
    if (!value) return '';
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
  }

  /** Parsed by hand: "YYYY-MM-DDTHH:mm" in local time (engines differ on strings without an offset). */
  private fromLocalInput(value: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
    if (!match) return null;
    const [, year, month, day, hour, minute] = match.map(Number);
    const date = new Date(year, month - 1, day, hour, minute);
    return Number.isNaN(date.getTime()) ? null : date;
  }
}

export const pollDraftService = PollDraftService.getInstance();
