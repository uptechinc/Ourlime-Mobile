const URL_PATTERN = /https?:\/\/[^\s<]+/gi;
const TRAILING_PUNCTUATION = /[.,!?;:)\]}'"]+$/;

export type MessageTextPart = { text: string; isLink: boolean };

/** The text of a message in order, with its web addresses on their own (without a full stop or bracket after them). */
export function splitLinks(text: string): MessageTextPart[] {
  const parts: MessageTextPart[] = [];
  let end = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    const link = match[0].replace(TRAILING_PUNCTUATION, '');
    if (match.index > end) parts.push({ text: text.slice(end, match.index), isLink: false });
    parts.push({ text: link, isLink: true });
    end = match.index + link.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end), isLink: false });
  return parts;
}
