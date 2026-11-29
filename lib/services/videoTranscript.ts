export type VideoCaption = { start: number; end: number; text: string };

type VideoTranscript = { kind: 'plain' | 'invalid'; text: string } | { kind: 'captions'; text: string; cues: VideoCaption[] };

const HEADER = /^WEBVTT(?:[ \t].*)?$/;
const TIMING = /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t].*)?$/;
const TIMESTAMP = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/;
const SKIPPED_BLOCK = /^(?:NOTE(?:[ \t]|$)|STYLE$|REGION$)/;
const CUE_TAG = /<\/?(?:[biur]|ruby|rt|c|v|lang)(?:[.\s][^<>\r\n]+)?>|<(?:\d{2,}:)?[0-5]\d:[0-5]\d\.\d{3}>/gi;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', nbsp: '\u00a0', lrm: '\u200e', rlm: '\u200f' };

function parseTimestamp(value: string): number {
  const timestamp = TIMESTAMP.exec(value);
  if (!timestamp) return NaN;
  const [, hours, minutes, seconds, milliseconds] = timestamp;
  return Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(milliseconds) / 1000;
}

export function parseVideoTranscript(text: string): VideoTranscript {
  const normalized = text.trim().replace(/\r\n?/g, '\n');
  if (!HEADER.test(normalized.split('\n', 1)[0])) return { kind: 'plain', text };

  const [header, ...blocks] = normalized.split(/\n[ \t]*\n+/);
  const invalid: VideoTranscript = { kind: 'invalid', text };
  if (!HEADER.test(header) || !blocks.length) return invalid;

  const cues: VideoCaption[] = [];
  for (const block of blocks) {
    const [first, ...lines] = block.trim().split('\n');
    if (SKIPPED_BLOCK.test(first)) continue;
    const match = TIMING.exec(first.trim()) ?? (!first.includes('-->') ? TIMING.exec(lines.shift()?.trim() ?? '') : null);
    if (!match) return invalid;
    const start = parseTimestamp(match[1]);
    const end = parseTimestamp(match[2]);
    const cue = lines.join('\n').replace(CUE_TAG, '').replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_token, entity: string) => ENTITIES[entity]).trim();
    if (!cue || !Number.isFinite(start) || !Number.isFinite(end) || end <= start || (cues.length && start < cues[cues.length - 1].start)) return invalid;
    cues.push({ start, end, text: cue });
  }
  return cues.length ? { kind: 'captions', text: cues.map((cue) => cue.text).join('\n'), cues } : invalid;
}
