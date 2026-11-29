export type AssessmentMode = 'submission' | 'practical' | 'oral';

export type AssessmentKind = 'assignment' | 'quiz';

export type LearnerAccommodation = {
  lessonId: string;
  kind: AssessmentKind;
  adjusted: boolean;
  dueDate: string | null;
  lateAcceptedUntil: string | null;
  quizClosesAt: string | null;
  maxAttempts: number | null;
  extraAttempts: number;
};

export type LearnerAssessmentAdjustments = {
  accommodation: LearnerAccommodation | null;
  assessmentMode: AssessmentMode | null;
};

export type StaffAccommodation = LearnerAccommodation & {
  studentId: string;
  studentName: string;
  cohortId: string;
  extraLateDays: number;
  quizExtraMinutes: number;
  requestedDueDate: string | null;
  requestedQuizClosesAt: string | null;
  note: string;
  updatedByRole: string;
  updatedAt: string | null;
};

export type StaffAccommodationList = {
  lessonId: string;
  kind: AssessmentKind;
  assessmentMode: AssessmentMode | null;
  canEdit: boolean;
  accommodations: StaffAccommodation[];
};

export type AccommodationInput = {
  lessonId: string;
  studentId: string;
  dueDate?: string | null;
  extraLateDays?: number;
  quizClosesAt?: string | null;
  quizExtraMinutes?: number;
  extraAttempts?: number;
  note?: string;
};

export type QuizKeyEntry = { id: string; correctIndex?: number; explanation?: string };

export type QuizKeyQuestion = { id: string; title: string; type: 'mcq' | 'tf' | 'short'; options: string[]; points: number };

export type QuizKeyCorrection = {
  id: string;
  lessonId: string;
  fromVersion: number;
  toVersion: number;
  reason: string;
  changedQuestionIds: string[];
  actorRole: string;
  createdAt: string | null;
  rescore: { processed: number; changed: number; skipped: number; done: boolean };
};

export type QuizKeyCorrectionState = {
  lessonId: string;
  keyVersion: number;
  key: QuizKeyEntry[];
  questions: QuizKeyQuestion[];
  corrections: QuizKeyCorrection[];
};

export type QuizKeyChange = { id: string; correctIndex?: number | null; explanation?: string | null };

export type RescorePage = {
  lessonId: string;
  keyVersion: number;
  processed: number;
  changed: number;
  skipped: number;
  done: boolean;
  nextCursor: string | null;
};

export type LearnerQuizCorrection = {
  attemptId: string;
  attemptNumber: number;
  previousPercent: number | null;
  percent: number | null;
  previousScore: number;
  score: number;
  maxScore: number;
  reason: string;
  correctedAt: string | null;
};

export type ObservedOutcomeInput = {
  lessonId: string;
  studentId: string;
  observedAt: string;
  observation: string;
  score?: number;
  rubricScores?: { criterionId: string; levelId: string; feedback?: string }[];
  feedback?: string;
};

export type ObservedOutcomeResult = {
  submissionId: string;
  created: boolean;
  assessmentMode: AssessmentMode;
  observedAt: string;
};
