import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import { decodeLicenceBlockPage, LICENCE_BLOCKS_PAGE_SIZE, type LicenceBlockPage } from '@/lib/services/MediaLicenceBlockRules';

/**
 * Round 3 learning records through the manageLearning callable (each behind a server flag, off by default; the server
 * refuses every call while its flag is off), the same contract as the website:
 *  - offline media licences (mediaLicences): the instructor allows a course file offline with licence terms (name, notes,
 *    1–5 devices, 1–30 days), changes them, and revokes a file's licences; learners only see that offline use is coming
 *    (this app has no offline download yet);
 *  - record correction requests (recordCorrections): the learner asks; the course's staff decide with a note.
 */
export type OfflineTarget = { kind: 'resource' | 'lesson'; id: string };
export type OfflineTermsInput = { label: string; notes: string; maxDevices: number; durationDays: number };
export type OfflineTerms = OfflineTermsInput & { target: OfflineTarget; targetKey: string; title: string; permitted: boolean };
export type OfflineCandidate = { target: OfflineTarget; title: string; type: string };
export type CourseOfflineTerms = { terms: OfflineTerms[]; candidates: OfflineCandidate[] };
export type MyOfflineCourse = { courseId: string; courseTitle: string; files: OfflineTerms[] };

export const OFFLINE_TERMS_DEFAULTS: OfflineTermsInput = { label: 'Course licence', notes: '', maxDevices: 2, durationDays: 7 };
export const offlineTargetKey = (target: OfflineTarget): string => `${target.kind}-${target.id}`;

export type CorrectionKind = 'attendance' | 'assignment_grade' | 'quiz_attempt' | 'progress';
export type CorrectionStatus = 'open' | 'approved' | 'declined' | 'withdrawn';
export type RecordValue = { [key: string]: string | number | boolean | null };
export type RecordCorrection = {
  id: string; courseId: string; courseTitle: string; kind: CorrectionKind; recordId: string; recordTitle: string; learnerName: string; reason: string;
  current: RecordValue; requested: RecordValue; status: CorrectionStatus; outcome: 'applied' | 'manual' | null; manualAction: string; decisionNote: string; createdAt: string | null;
};
export type CorrectableRecord = { kind: CorrectionKind; recordId: string; title: string; current: RecordValue };
export type CorrectionRequestInput = {
  kind: CorrectionKind; recordId: string; reason: string;
  requestedStatus?: 'present' | 'absent' | 'excused'; requestedScore?: number; requestedCompleted?: boolean;
};

export const CORRECTION_KIND_LABELS: { [kind in CorrectionKind]: string } = {
  attendance: 'Attendance mark', assignment_grade: 'Assignment grade', quiz_attempt: 'Quiz attempt score', progress: 'Lesson completion',
};
export const CORRECTION_STATUS_LABELS: { [status in CorrectionStatus]: string } = {
  open: 'Waiting for a decision', approved: 'Approved', declined: 'Declined', withdrawn: 'Withdrawn',
};

export function describeRecordValue(kind: CorrectionKind, value: RecordValue): string {
  if (kind === 'attendance') return typeof value.status === 'string' ? value.status.charAt(0).toUpperCase() + value.status.slice(1) : '—';
  if (kind === 'progress') return value.completed === true ? 'Finished' : value.completed === false ? 'Not finished' : '—';
  if (typeof value.score !== 'number') return '—';
  return typeof value.maxScore === 'number' ? `${value.score} / ${value.maxScore}` : String(value.score);
}

const KINDS: readonly CorrectionKind[] = ['attendance', 'assignment_grade', 'quiz_attempt', 'progress'];
const STATUSES: readonly CorrectionStatus[] = ['open', 'approved', 'declined', 'withdrawn'];
type Source = { [key: string]: unknown };
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const record = (value: unknown): Source => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : {});
const list = (value: unknown): Source[] => (Array.isArray(value) ? value.map(record) : []);
const recordValue = (value: unknown): RecordValue => Object.fromEntries(Object.entries(record(value))
  .filter(([, entry]) => entry === null || ['string', 'number', 'boolean'].includes(typeof entry))) as RecordValue;
const target = (value: unknown): OfflineTarget => ({ kind: record(value).kind === 'lesson' ? 'lesson' : 'resource', id: text(record(value).id) });
const integer = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : fallback);

function decodeTerms(value: unknown): OfflineTerms {
  const source = record(value);
  const decodedTarget = target(source.target);
  return {
    target: decodedTarget, targetKey: offlineTargetKey(decodedTarget), title: text(source.title) || 'Course file', permitted: source.permitted === true,
    label: text(source.label) || OFFLINE_TERMS_DEFAULTS.label, notes: text(source.notes),
    maxDevices: integer(source.maxDevices, OFFLINE_TERMS_DEFAULTS.maxDevices), durationDays: integer(source.durationDays, OFFLINE_TERMS_DEFAULTS.durationDays),
  };
}

function decodeCorrection(value: unknown): RecordCorrection | null {
  const source = record(value);
  const kind = KINDS.find((entry) => entry === source.kind);
  if (!kind || !text(source.id)) return null;
  return {
    id: text(source.id), courseId: text(source.courseId), courseTitle: text(source.courseTitle), kind, recordId: text(source.recordId),
    recordTitle: text(source.recordTitle) || 'Record', learnerName: text(source.learnerName) || 'Learner', reason: text(source.reason),
    current: recordValue(source.current), requested: recordValue(source.requested), status: STATUSES.find((entry) => entry === source.status) ?? 'open',
    outcome: source.outcome === 'applied' || source.outcome === 'manual' ? source.outcome : null, manualAction: text(source.manualAction),
    decisionNote: text(source.decisionNote), createdAt: text(source.createdAt) || null,
  };
}

const corrections = (value: unknown): RecordCorrection[] => list(value).flatMap((entry) => { const decoded = decodeCorrection(entry); return decoded ? [decoded] : []; });

/** The server's message for a refused call (it is written for people), or the fallback. */
export function recordsErrorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.replace(/^.*?:\s*/, '') : '';
  return message && message.length < 200 && !/internal/i.test(message) ? message : fallback;
}

class LearningRecordsService {
  private static instance: LearningRecordsService;

  public static getInstance(): LearningRecordsService {
    return this.instance ??= new LearningRecordsService();
  }

  private async call(request: { action: string; [key: string]: unknown }): Promise<Source> {
    const result = await httpsCallable<typeof request, unknown>(getFunctions(app), 'manageLearning', { timeout: 30_000 })(request);
    return record(result.data);
  }

  public async courseOfflineTerms(courseId: string): Promise<CourseOfflineTerms> {
    const result = await this.call({ action: 'media_offline_terms', courseId });
    return { terms: list(result.terms).map(decodeTerms), candidates: list(result.candidates).map((entry) => ({ target: target(entry.target), title: text(entry.title) || 'Course file', type: text(entry.type) })) };
  }

  /** Allows a file offline with these terms (or changes them), or withdraws it, which revokes its licences (`revoked`). */
  public async setOffline(courseId: string, offlineTarget: OfflineTarget, permitted: boolean, terms: OfflineTermsInput): Promise<{ terms: OfflineTerms; revoked: number }> {
    const result = await this.call({ action: 'set_media_offline', courseId, target: offlineTarget, permitted, terms });
    return { terms: decodeTerms(result.terms), revoked: typeof result.revoked === 'number' ? result.revoked : 0 };
  }

  /** Revokes every licence already issued for one file; the file stays allowed offline, so learners can ask again. */
  public async revokeFileLicences(courseId: string, offlineTarget: OfflineTarget): Promise<number> {
    const result = await this.call({ action: 'revoke_media_licences', courseId, target: offlineTarget });
    return typeof result.revoked === 'number' ? result.revoked : 0;
  }

  /** Learners blocked from offline licences (owner or admin only), one page of at most 100; `cursor` is the last nextCursor. */
  public async licenceBlocks(courseId: string, cursor?: string | null): Promise<LicenceBlockPage> {
    return decodeLicenceBlockPage(await this.call({ action: 'media_licence_blocks', courseId, limit: LICENCE_BLOCKS_PAGE_SIZE, ...(cursor ? { cursor } : {}) }));
  }

  /** Blocks one learner from offline licences in this course (no licence needed); returns how many it revoked. */
  public async blockLicenceLearner(courseId: string, userId: string): Promise<number> {
    const result = await this.call({ action: 'revoke_media_licences', courseId, userId });
    return typeof result.revoked === 'number' ? result.revoked : 0;
  }

  /** Lets one blocked learner ask for offline licences again. */
  public async liftLicenceBlock(courseId: string, userId: string): Promise<void> {
    await this.call({ action: 'revoke_media_licences', courseId, userId, lift: true });
  }

  public async myOfflineMedia(): Promise<MyOfflineCourse[]> {
    return list((await this.call({ action: 'my_offline_media' })).courses).map((entry) => ({
      courseId: text(entry.courseId), courseTitle: text(entry.courseTitle) || 'Course', files: list(entry.files).map(decodeTerms),
    }));
  }

  public async myCorrections(): Promise<RecordCorrection[]> {
    return corrections((await this.call({ action: 'my_record_corrections' })).corrections);
  }

  public async correctableRecords(courseId: string): Promise<CorrectableRecord[]> {
    return list((await this.call({ action: 'correctable_records', courseId })).records).flatMap((entry) => {
      const kind = KINDS.find((candidate) => candidate === entry.kind);
      return kind && text(entry.recordId) ? [{ kind, recordId: text(entry.recordId), title: text(entry.title) || 'Record', current: recordValue(entry.current) }] : [];
    });
  }

  public async requestCorrection(input: CorrectionRequestInput): Promise<void> {
    await this.call({ action: 'request_record_correction', ...input });
  }

  public async withdrawCorrection(correctionId: string): Promise<void> {
    await this.call({ action: 'withdraw_record_correction', correctionId });
  }

  public async courseCorrections(courseId: string): Promise<RecordCorrection[]> {
    return corrections((await this.call({ action: 'record_corrections', courseId })).corrections);
  }

  public async decideCorrection(correctionId: string, decision: 'approve' | 'decline', note: string, regrade?: { score: number }): Promise<RecordCorrection | null> {
    return decodeCorrection((await this.call({ action: 'decide_record_correction', correctionId, decision, note, ...(regrade ? { regrade } : {}) })).correction);
  }
}

export const learningRecordsService = LearningRecordsService.getInstance();
