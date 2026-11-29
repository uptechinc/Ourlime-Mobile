import { parseVideoTranscript } from './videoTranscript';

type SearchLesson = {
  id: string;
  title: string;
  description?: string;
  content?: string;
  transcript?: string;
  attachments?: readonly { name: string }[];
  isPublished?: boolean;
};
type SearchModule<TLesson extends SearchLesson> = { title: string; isPublished?: boolean; lessons?: readonly TLesson[] };
type SearchResource = { id: string; title: string; description?: string; format?: string };
type SearchText = { moduleTitle: string; title: string; searchable: string };
type SearchEntry<TLesson extends SearchLesson> = SearchText & { lesson: TLesson };
const MAX_TEXT_LENGTH = 16_000;
export const COURSE_SEARCH_RESULT_LIMIT = 30;

function normalize(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('en-TT').replace(/\s+/g, ' ').trim();
}

function contentText(value: string | undefined): string {
  if (!value || /^https?:\/\//i.test(value.trim())) return '';
  return value.slice(0, MAX_TEXT_LENGTH).replace(/<[^<>]{0,500}>/g, ' ');
}

function transcriptText(value: string | undefined): string {
  const transcript = parseVideoTranscript((value ?? '').slice(0, MAX_TEXT_LENGTH));
  return transcript.kind === 'captions' ? transcript.text : contentText(transcript.text);
}

/** Index the curriculum already authorized and loaded by the workspace. Quiz keys and external file bodies are outside the index. */
export function buildCourseSearchIndex<TLesson extends SearchLesson>(modules: readonly SearchModule<TLesson>[]): SearchEntry<TLesson>[] {
  return modules.filter((module) => module.isPublished !== false).flatMap((module) => (module.lessons ?? []).filter((lesson) => lesson.isPublished !== false).map((lesson) => ({
    lesson, moduleTitle: module.title,
    title: normalize(lesson.title),
    searchable: normalize([
      lesson.title, module.title, lesson.description, contentText(lesson.content), transcriptText(lesson.transcript),
      ...(lesson.attachments ?? []).slice(0, 20).map(({ name }) => name.slice(0, 240)),
    ].join(' ')),
  })));
}

export function buildCourseResourceSearchIndex<TResource extends SearchResource>(
  modules: readonly { title: string; isPublished?: boolean; resources?: readonly TResource[] }[],
): (SearchText & { resource: TResource })[] {
  return modules.filter((module) => module.isPublished !== false).flatMap((module) => (module.resources ?? []).map((resource) => ({
    resource, moduleTitle: module.title, title: normalize(resource.title),
    searchable: normalize([resource.title, module.title, contentText(resource.description), resource.format].join(' ')),
  })));
}

export function searchCourseContent<Entry extends SearchText>(index: readonly Entry[], query: string) {
  const normalized = normalize(query.slice(0, 120));
  if (normalized.length < 2) return { matches: [], total: 0 };
  const words = normalized.split(' ').slice(0, 12);
  const matches = index.filter((entry) => words.every((word) => entry.searchable.includes(word)));
  const titleMatches = matches.filter((entry) => entry.title.includes(normalized));
  const bodyMatches = matches.filter((entry) => !entry.title.includes(normalized));
  return { matches: [...titleMatches, ...bodyMatches].slice(0, COURSE_SEARCH_RESULT_LIMIT), total: matches.length };
}
