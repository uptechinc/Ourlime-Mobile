/*
 * The course accessibility checklist shown before publishing (WCAG 2.2 AA as the design goal; the spec's "accessibility
 * checklist" for course authoring). Kept identical in the website (lib/eLearning/) and the app (lib/helpers/).
 *
 * Automatic checks read the curriculum as the author has it; manual checks are things only a person can judge, so the
 * author ticks them. The checklist advises: it never blocks publishing, and the server does not enforce it.
 */

type ReviewLesson = { title: string; type: string; transcript?: string };
type ReviewModule = { lessons: readonly ReviewLesson[] };

export function missingVideoTranscripts(modules: readonly ReviewModule[]): ReviewLesson[] {
  return modules.flatMap(({ lessons }) => lessons.filter((lesson) => lesson.type === 'video' && !lesson.transcript?.trim()));
}

export type AccessibilityLesson = {
  title: string;
  /** video, text, document, quiz, assignment, resource. */
  type: string;
  transcript?: string;
  /** Lesson text (plain text or HTML). */
  content?: string;
  description?: string;
  /** The kind of the attached file, when there is one: video, pdf, document or image. */
  attachedFileType?: string | null;
};
export type AccessibilityModule = { title?: string; lessons: readonly AccessibilityLesson[] };

export type AccessibilityCheckId =
  | 'video_transcripts'
  | 'image_text_alternatives'
  | 'text_headings'
  | 'link_text'
  | 'lesson_titles'
  | 'attachments_readable'
  | 'not_sensory_only'
  | 'readable_contrast';
/** pass: nothing to do; attention: something to fix (lessons lists where); confirm: the author must check it by hand. */
export type AccessibilityCheckStatus = 'pass' | 'attention' | 'confirm';
export type AccessibilityCheck = {
  id: AccessibilityCheckId;
  label: string;
  detail: string;
  status: AccessibilityCheckStatus;
  /** Titles of the lessons that need attention (at most five; count has the total). */
  lessons: string[];
  count: number;
  /** Fixed in the curriculum step. */
  fixInCurriculum: boolean;
};

/** A text lesson longer than this (in characters of text) should be broken up with headings. */
export const HEADING_TEXT_THRESHOLD = 1200;
const LESSON_LIST_LIMIT = 5;
const GENERIC_LINK_TEXT = /^(click here|here|read more|more|link|this link|this|go|open)$/i;
const URL_TEXT = /^(https?:\/\/|www\.)\S+$/i;

const titleOf = (lesson: AccessibilityLesson): string => lesson.title.trim() || 'Untitled lesson';
const stripTags = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
const isLink = (content: string): boolean => /^https?:\/\/\S+$/i.test(content.trim());

/** <img> tags without a non-empty alt (alt="" is allowed only for decoration, which a lesson image rarely is). */
export function imagesWithoutAlt(content: string): number {
  const images = content.match(/<img\b[^>]*>/gi) ?? [];
  return images.filter((tag) => {
    const alt = /\balt\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
    return !alt || !(alt[2] ?? alt[3] ?? '').trim();
  }).length;
}

/** Whether lesson text has headings: HTML h2 to h6, or Markdown-style "## Heading" lines. */
export function hasHeadings(content: string): boolean {
  return /<h[2-6]\b/i.test(content) || /^\s{0,3}#{1,6}\s+\S/m.test(content);
}

/** Links whose visible text does not say where they go ("click here", or the bare address). */
export function unclearLinks(content: string): number {
  const anchors = [...content.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((match) => stripTags(match[1] ?? ''));
  const unclearAnchors = anchors.filter((text) => !text || GENERIC_LINK_TEXT.test(text) || URL_TEXT.test(text)).length;
  // Bare addresses in plain text (outside tags and anchors).
  const plain = content.replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, ' ').replace(/<[^>]*>/g, ' ');
  const bare = (plain.match(/(^|\s)(https?:\/\/|www\.)\S+/gi) ?? []).length;
  return unclearAnchors + bare;
}

const textLessons = (lessons: readonly AccessibilityLesson[]): AccessibilityLesson[] =>
  lessons.filter((lesson) => lesson.type !== 'video' && typeof lesson.content === 'string' && lesson.content.trim() !== '' && !isLink(lesson.content));

function automatic(id: AccessibilityCheckId, label: string, passDetail: string, attentionDetail: (count: number) => string, flagged: readonly AccessibilityLesson[]): AccessibilityCheck {
  const count = flagged.length;
  return {
    id, label, status: count > 0 ? 'attention' : 'pass', detail: count > 0 ? attentionDetail(count) : passDetail,
    lessons: flagged.slice(0, LESSON_LIST_LIMIT).map(titleOf), count, fixInCurriculum: true,
  };
}

const lessonsWord = (count: number): string => (count === 1 ? '1 lesson' : `${count} lessons`);

/** The checklist for a course as it stands. Manual checks are always listed; the author ticks them in the review. */
export function courseAccessibilityChecklist(modules: readonly AccessibilityModule[]): AccessibilityCheck[] {
  const lessons = modules.flatMap((module) => module.lessons);
  const withText = textLessons(lessons);
  const videos = lessons.filter((lesson) => lesson.type === 'video' && !lesson.transcript?.trim());
  const images = lessons.filter((lesson) => {
    const inlineMissing = typeof lesson.content === 'string' && imagesWithoutAlt(lesson.content) > 0;
    // An attached picture needs words that say what it shows: the lesson's description or its text.
    const describedBy = stripTags(`${lesson.description ?? ''} ${lesson.content && !isLink(lesson.content) ? lesson.content : ''}`);
    return inlineMissing || (lesson.attachedFileType === 'image' && describedBy.length < 20);
  });
  const longWithoutHeadings = withText.filter((lesson) => stripTags(lesson.content ?? '').length > HEADING_TEXT_THRESHOLD && !hasHeadings(lesson.content ?? ''));
  const links = withText.filter((lesson) => unclearLinks(lesson.content ?? '') > 0);
  // A title repeated within one module is ambiguous; the same "Summary" in every module is fine.
  const titles = modules.flatMap((module) => {
    const seen = new Set<string>();
    return module.lessons.filter((lesson) => {
      const key = lesson.title.trim().toLowerCase();
      const generic = !key || /^(untitled( lesson)?|lesson\s*\d*|new lesson)$/.test(key);
      const duplicate = key !== '' && seen.has(key);
      seen.add(key);
      return generic || duplicate;
    });
  });
  const hasAttachments = lessons.some((lesson) => Boolean(lesson.attachedFileType) && lesson.attachedFileType !== 'video');

  return [
    automatic('video_transcripts', 'Videos have a transcript or captions', 'Every video lesson has a transcript. Check it includes spoken words and meaningful sounds.',
      (count) => `${count === 1 ? '1 video has' : `${count} videos have`} no transcript. Add one (plain text, or WebVTT for timed captions), or check the original video has captions.`, videos),
    automatic('image_text_alternatives', 'Images have a text alternative', 'No lesson image is missing a description.',
      (count) => `${lessonsWord(count)} ${count === 1 ? 'has' : 'have'} an image without alt text or a description. Say what the image shows in the lesson text or description.`, images),
    automatic('text_headings', 'Long text lessons use headings', 'Text lessons are short or broken up with headings.',
      (count) => `${lessonsWord(count)} ${count === 1 ? 'is' : 'are'} long with no headings. Add headings so screen reader users can move through the sections.`, longWithoutHeadings),
    automatic('link_text', 'Links say where they go', 'Links in lesson text are described.',
      (count) => `${lessonsWord(count)} ${count === 1 ? 'has' : 'have'} a link shown as a bare address or "click here". Use words that say where the link goes.`, links),
    automatic('lesson_titles', 'Lessons have clear, distinct titles', 'Every lesson has its own title.',
      (count) => `${lessonsWord(count)} ${count === 1 ? 'has' : 'have'} a missing, generic or repeated title. Clear titles help learners find their place.`, titles),
    ...(hasAttachments ? [{
      id: 'attachments_readable' as const, label: 'Attachments are readable', status: 'confirm' as const, lessons: [], count: 0, fixInCurriculum: false,
      detail: 'Open each attachment: its text can be selected (not a scanned picture of text) and the reading order is clear.',
    }] : []),
    {
      id: 'not_sensory_only', label: 'Nothing relies on sight, sound or colour alone', status: 'confirm', lessons: [], count: 0, fixInCurriculum: false,
      detail: 'Instructions still make sense without the image, the sound or the colour (for example "the red box" also says which box).',
    },
    {
      id: 'readable_contrast', label: 'Text in images and slides is easy to read', status: 'confirm', lessons: [], count: 0, fixInCurriculum: false,
      detail: 'Text in pictures, slides and videos is large enough and contrasts clearly with its background.',
    },
  ];
}

/** How many automatic checks need attention. */
export function accessibilityAttentionCount(checks: readonly AccessibilityCheck[]): number {
  return checks.filter((check) => check.status === 'attention').length;
}
