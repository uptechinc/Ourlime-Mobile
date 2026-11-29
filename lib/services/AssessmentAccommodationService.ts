import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';
import { nativeSessionService } from './NativeSessionService';
import type {
  AccommodationInput,
  AssessmentMode,
  LearnerAccommodation,
  LearnerAssessmentAdjustments,
  LearnerQuizCorrection,
  ObservedOutcomeInput,
  QuizKeyChange,
  QuizKeyCorrection,
  QuizKeyCorrectionState,
  QuizKeyEntry,
  QuizKeyQuestion,
  RescorePage,
  StaffAccommodation,
  StaffAccommodationList,
} from '@/lib/types/assessmentAccommodations';

type Source = { [field: string]: unknown };

const object = (value: unknown): Source | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : null);
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const count = (value: unknown): number => Math.max(0, Math.floor(finite(value) ?? 0));
const iso = (value: unknown): string | null => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null);
const list = <Item>(value: unknown, decode: (entry: unknown) => Item | null): Item[] =>
  (Array.isArray(value) ? value.map(decode).filter((item): item is Item => item !== null) : []);

export function readAssessmentMode(value: unknown): AssessmentMode {
  return value === 'practical' || value === 'oral' ? value : 'submission';
}

export function decodeLearnerAccommodation(value: unknown): LearnerAccommodation | null {
  const source = object(value);
  if (!source || !text(source.lessonId)) return null;
  const maxAttempts = finite(source.maxAttempts);
  return {
    lessonId: text(source.lessonId), kind: source.kind === 'quiz' ? 'quiz' : 'assignment', adjusted: source.adjusted === true,
    dueDate: iso(source.dueDate), lateAcceptedUntil: iso(source.lateAcceptedUntil), quizClosesAt: iso(source.quizClosesAt),
    maxAttempts: maxAttempts === null ? null : Math.floor(maxAttempts), extraAttempts: count(source.extraAttempts),
  };
}

export function decodeStaffAccommodation(value: unknown): StaffAccommodation | null {
  const learner = decodeLearnerAccommodation(value);
  const source = object(value);
  if (!learner || !source || !text(source.studentId)) return null;
  return {
    ...learner, studentId: text(source.studentId), studentName: text(source.studentName) || 'Learner', cohortId: text(source.cohortId),
    extraLateDays: count(source.extraLateDays), quizExtraMinutes: count(source.quizExtraMinutes), requestedDueDate: iso(source.requestedDueDate),
    requestedQuizClosesAt: iso(source.requestedQuizClosesAt), note: text(source.note), updatedByRole: text(source.updatedByRole) || 'instructor', updatedAt: iso(source.updatedAt),
  };
}

function decodeKeyEntry(value: unknown): QuizKeyEntry | null {
  const source = object(value);
  if (!source || !text(source.id)) return null;
  const correctIndex = finite(source.correctIndex);
  return { id: text(source.id), ...(correctIndex !== null ? { correctIndex: Math.floor(correctIndex) } : {}), ...(text(source.explanation) ? { explanation: text(source.explanation) } : {}) };
}

function decodeKeyQuestion(value: unknown): QuizKeyQuestion | null {
  const source = object(value);
  if (!source || !text(source.id)) return null;
  const type = source.type === 'tf' || source.type === 'short' ? source.type : 'mcq';
  return { id: text(source.id), title: text(source.title) || 'Question', type, options: list(source.options, (option) => text(option) || null), points: finite(source.points) ?? 1 };
}

export function decodeCorrection(value: unknown): QuizKeyCorrection | null {
  const source = object(value);
  if (!source || !text(source.id)) return null;
  const rescore = object(source.rescore) ?? {};
  return {
    id: text(source.id), lessonId: text(source.lessonId), fromVersion: count(source.fromVersion), toVersion: count(source.toVersion), reason: text(source.reason),
    changedQuestionIds: list(source.changedQuestionIds, (entry) => text(entry) || null), actorRole: text(source.actorRole) || 'instructor', createdAt: iso(source.createdAt),
    rescore: { processed: count(rescore.processed), changed: count(rescore.changed), skipped: count(rescore.skipped), done: rescore.done === true },
  };
}

export function decodeLearnerCorrection(value: unknown): LearnerQuizCorrection | null {
  const source = object(value);
  if (!source || !text(source.attemptId)) return null;
  return {
    attemptId: text(source.attemptId), attemptNumber: count(source.attemptNumber), previousPercent: finite(source.previousPercent), percent: finite(source.percent),
    previousScore: finite(source.previousScore) ?? 0, score: finite(source.score) ?? 0, maxScore: finite(source.maxScore) ?? 0, reason: text(source.reason), correctedAt: iso(source.correctedAt),
  };
}

const formatInstant = (value: string | null): string => (value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** What the learner is told about practical and oral work (null for ordinary hand-ins). */
export function assessmentModeNotice(mode: AssessmentMode | null | undefined): string | null {
  if (mode === 'oral') return 'Assessed orally. There is nothing to upload: your instructor records the result.';
  if (mode === 'practical') return 'Assessed in person. Your instructor records the result; you can still hand in evidence.';
  return null;
}

/** "Your adjusted dates" lines (never the staff note). */
export function adjustedDateLines(accommodation: LearnerAccommodation | null | undefined): string[] {
  if (!accommodation?.adjusted) return [];
  const lines: string[] = [];
  if (accommodation.kind === 'assignment') {
    if (accommodation.dueDate) lines.push(`Your due date: ${formatInstant(accommodation.dueDate)}`);
    if (accommodation.lateAcceptedUntil) lines.push(`Late work accepted until ${formatInstant(accommodation.lateAcceptedUntil)}`);
  } else {
    if (accommodation.quizClosesAt) lines.push(`Your quiz closes ${formatInstant(accommodation.quizClosesAt)}`);
    if (accommodation.maxAttempts !== null && accommodation.extraAttempts > 0) lines.push(`${accommodation.maxAttempts} attempts allowed for you (${accommodation.extraAttempts} extra)`);
  }
  return lines;
}

export function accommodationSummary(accommodation: StaffAccommodation): string {
  const parts: string[] = [];
  if (accommodation.kind === 'assignment') {
    if (accommodation.requestedDueDate) parts.push(`Due ${formatInstant(accommodation.requestedDueDate)}`);
    if (accommodation.extraLateDays > 0) parts.push(`${accommodation.extraLateDays} extra late ${accommodation.extraLateDays === 1 ? 'day' : 'days'}`);
  } else {
    if (accommodation.requestedQuizClosesAt) parts.push(`Closes ${formatInstant(accommodation.requestedQuizClosesAt)}`);
    if (accommodation.quizExtraMinutes > 0) parts.push(`${accommodation.quizExtraMinutes} extra minutes`);
    if (accommodation.extraAttempts > 0) parts.push(`${accommodation.extraAttempts} extra ${accommodation.extraAttempts === 1 ? 'attempt' : 'attempts'}`);
  }
  return parts.join(' · ') || 'No change';
}

export function correctionNotice(correction: LearnerQuizCorrection): string {
  const percent = (value: number | null): string => (typeof value === 'number' ? `${Math.round(value)}%` : 'not scored');
  const change = `Attempt ${correction.attemptNumber} went from ${percent(correction.previousPercent)} to ${percent(correction.percent)}.`;
  return correction.reason ? `${change} ${correction.reason}` : change;
}

/** A whole number typed in a field: null when empty, NaN when invalid or above the maximum. */
export function readWholeNumber(value: string, maximum: number): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  const parsed = Number(trimmed);
  return parsed <= maximum ? parsed : Number.NaN;
}

/**
 * Accommodations, quiz answer-key corrections and practical/oral outcomes through the manageLearning callable. The
 * server decides who may do what (course manager sets accommodations; staff of the learner's class record outcomes)
 * and applies every rule; the app only shows what it returns.
 */
export class AssessmentAccommodationService {
  private static instance: AssessmentAccommodationService;
  private constructor() {}

  public static getInstance(): AssessmentAccommodationService {
    if (!AssessmentAccommodationService.instance) AssessmentAccommodationService.instance = new AssessmentAccommodationService();
    return AssessmentAccommodationService.instance;
  }

  public async getMyAdjustments(lessonId: string): Promise<LearnerAssessmentAdjustments> {
    const result = object(await this.call({ action: 'my_assessment_accommodation', lessonId })) ?? {};
    return { accommodation: decodeLearnerAccommodation(result.accommodation), assessmentMode: result.assessmentMode === undefined || result.assessmentMode === null ? null : readAssessmentMode(result.assessmentMode) };
  }

  public async getMyQuizCorrections(lessonId: string): Promise<LearnerQuizCorrection[]> {
    const result = object(await this.call({ action: 'my_quiz_corrections', lessonId })) ?? {};
    return list(result.corrections, decodeLearnerCorrection);
  }

  public async list(lessonId: string): Promise<StaffAccommodationList> {
    const result = object(await this.call({ action: 'list_assessment_accommodations', lessonId })) ?? {};
    return {
      lessonId, kind: result.kind === 'quiz' ? 'quiz' : 'assignment', assessmentMode: result.assessmentMode ? readAssessmentMode(result.assessmentMode) : null,
      canEdit: result.canEdit === true, accommodations: list(result.accommodations, decodeStaffAccommodation),
    };
  }

  public async set(input: AccommodationInput): Promise<void> {
    await this.call({ action: 'set_assessment_accommodation', ...input, ...(input.note !== undefined ? { note: input.note.trim() } : {}) });
  }

  public async clear(lessonId: string, studentId: string): Promise<void> {
    await this.call({ action: 'clear_assessment_accommodation', lessonId, studentId });
  }

  public async getKeyCorrections(lessonId: string): Promise<QuizKeyCorrectionState> {
    const result = object(await this.call({ action: 'quiz_key_corrections', lessonId })) ?? {};
    return {
      lessonId, keyVersion: count(result.keyVersion), key: list(result.key, decodeKeyEntry), questions: list(result.questions, decodeKeyQuestion),
      corrections: list(result.corrections, decodeCorrection),
    };
  }

  public async correctKey(lessonId: string, questions: QuizKeyChange[], reason: string): Promise<QuizKeyCorrection> {
    const result = object(await this.call({ action: 'correct_quiz_key', lessonId, questions, reason: reason.trim() })) ?? {};
    const correction = decodeCorrection(result.correction);
    if (!correction) throw new Error('The correction was not confirmed. Pull down to refresh.');
    return correction;
  }

  public async rescore(lessonId: string, cursor: string | null): Promise<RescorePage> {
    const result = object(await this.call({ action: 'rescore_quiz_attempts', lessonId, ...(cursor ? { cursor } : {}) })) ?? {};
    return {
      lessonId, keyVersion: count(result.keyVersion), processed: count(result.processed), changed: count(result.changed), skipped: count(result.skipped),
      done: result.done === true, nextCursor: text(result.nextCursor) || null,
    };
  }

  /** Re-scores every page (at most 50 calls of 200 attempts), reporting progress after each. */
  public async rescoreAll(lessonId: string, onProgress?: (processed: number, changed: number) => void): Promise<{ processed: number; changed: number }> {
    let cursor: string | null = null;
    let processed = 0;
    let changed = 0;
    for (let page = 0; page < 50; page += 1) {
      const result = await this.rescore(lessonId, cursor);
      processed += result.processed;
      changed += result.changed;
      onProgress?.(processed, changed);
      if (result.done || !result.nextCursor) break;
      cursor = result.nextCursor;
    }
    return { processed, changed };
  }

  public async recordObservedOutcome(input: ObservedOutcomeInput): Promise<string> {
    const result = object(await this.call({ action: 'record_observed_outcome', ...input, observation: input.observation.trim() })) ?? {};
    return text(result.submissionId);
  }

  private async call(request: { action: string } & { [field: string]: unknown }): Promise<unknown> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Sign in to continue.');
    await nativeSessionService.ensure(userId);
    const result = await httpsCallable<typeof request, unknown>(getFunctions(app), 'manageLearning')(request);
    nativeSessionService.assertOwner(userId);
    return result.data;
  }
}

export const assessmentAccommodationService = AssessmentAccommodationService.getInstance();
