export const LEARNING_EXPORT_LABELS = {
  progress: 'Course progress',
  assignments: 'Assignment submissions and grades',
  attendance: 'Class attendance',
  study: 'Study notes and bookmarks',
} as const;

export type LearningExportKind = keyof typeof LEARNING_EXPORT_LABELS;
export type LearningExportRequest = { action: 'learner_export'; kind: LearningExportKind; cursor?: string };
export type LearningExportValue = string | number | boolean | null | LearningExportValue[] | { [key: string]: LearningExportValue };
export type LearningExportRecord = { [key: string]: LearningExportValue };
export type LearningExportPage = { kind: LearningExportKind; records: LearningExportRecord[]; cursor: string | null; generatedAt: string };
