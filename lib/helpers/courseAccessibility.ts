type ReviewLesson = { title: string; type: string; transcript?: string };
type ReviewModule = { lessons: readonly ReviewLesson[] };

export function missingVideoTranscripts(modules: readonly ReviewModule[]): ReviewLesson[] {
  return modules.flatMap(({ lessons }) => lessons.filter((lesson) => lesson.type === 'video' && !lesson.transcript?.trim()));
}
