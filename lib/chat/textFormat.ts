/**
 * Text formatting in chat messages: *bold*, _italic_, ~strike~, `code`, ```code blocks```, "- " and "1. " lists and
 * "> " quotes. Turns a message into data, never into HTML: components/chat/FormattedMessageText.tsx shows it, for group and
 * 1:1 chats. The message itself is saved as it was typed, so older apps show the marks.
 */

export type TextMark = 'bold' | 'italic' | 'strike' | 'code';
/** A piece of one line. With a url it is a link. */
export type TextSpan = { text: string; marks: TextMark[]; url?: string };
export type TextBlock =
    /** Lines without a list or quote mark. Line breaks are kept in the text. */
    | { kind: 'text'; spans: TextSpan[] }
    | { kind: 'quote'; spans: TextSpan[] }
    | { kind: 'bullets'; items: TextSpan[][] }
    /** The numbers are the ones that were typed. */
    | { kind: 'numbers'; items: { number: number; spans: TextSpan[] }[] }
    | { kind: 'code'; text: string };

type Atom = { start: number; end: number; span: TextSpan };

const MARKS: { readonly [character: string]: TextMark | undefined } = { '*': 'bold', '_': 'italic', '~': 'strike' };
const ATOM_PATTERN = /`[^`\n]+`|https?:\/\/[^\s<]+/gi;
const TRAILING_URL_PUNCTUATION = /[),.!?;:\]}]+$/;
const WORD_CHARACTER = /[\p{L}\p{N}]/u;
const CODE_BLOCK_PATTERN = /```([\s\S]+?)```/g;

/** Code points, so letters outside the basic plane count as letters. */
const isWordBefore = (text: string, index: number): boolean => WORD_CHARACTER.test(Array.from(text.slice(Math.max(0, index - 2), index)).at(-1) ?? '');
const isWordAt = (text: string, index: number): boolean => WORD_CHARACTER.test(String.fromCodePoint(text.codePointAt(index) ?? 32));
const isSpace = (character: string | undefined): boolean => character === undefined || /\s/.test(character);

/** Without the punctuation, or the closing mark of *https://…*, that follows a link. */
function trimUrl(url: string, before: string): string {
    let trimmed = url.replace(TRAILING_URL_PUNCTUATION, '');
    while (MARKS[trimmed.at(-1) ?? ''] && before.includes(trimmed.at(-1) ?? '')) trimmed = trimmed.slice(0, -1).replace(TRAILING_URL_PUNCTUATION, '');
    return trimmed;
}

/** Links and `code`: nothing inside them is a mark. */
function findAtoms(line: string): Atom[] {
    return [...line.matchAll(ATOM_PATTERN)].flatMap((match): Atom[] => {
        const start = match.index ?? 0;
        if (match[0].startsWith('`')) {
            const code = match[0].slice(1, -1);
            return code.trim() ? [{ start, end: start + match[0].length, span: { text: code, marks: ['code'] } }] : [];
        }
        const url = trimUrl(match[0], line.slice(0, start));
        return /^https?:\/\/./i.test(url) ? [{ start, end: start + url.length, span: { text: url, marks: [], url } }] : [];
    });
}

function parseLine(line: string): TextSpan[] {
    const atoms = findAtoms(line);
    const spans: TextSpan[] = [];
    const push = (text: string, marks: TextMark[]): void => {
        if (text) spans.push({ text, marks });
    };

    /** A mark closes after a non-space and before anything that is not a letter or number, so snake_case stays as it is. */
    const findClose = (character: string, from: number, end: number): number => {
        let atomIndex = atoms.findIndex((atom) => atom.end > from);
        for (let index = from; index < end; index += 1) {
            const atom = atomIndex < 0 ? undefined : atoms[atomIndex];
            if (atom && index >= atom.start) {
                index = atom.end - 1;
                atomIndex += 1;
                continue;
            }
            if (line[index] === character && index > from && !isSpace(line[index - 1]) && (index + 1 >= end || !isWordAt(line, index + 1))) return index;
        }
        return -1;
    };

    const walk = (start: number, end: number, marks: TextMark[]): void => {
        let plainFrom = start;
        let index = start;
        // After one failed search there is no closing mark further on either.
        const unclosed = new Set<string>();
        let atomIndex = atoms.findIndex((atom) => atom.start >= start);
        while (index < end) {
            while (atomIndex >= 0 && atomIndex < atoms.length && atoms[atomIndex].start < index) atomIndex += 1;
            const atom = atomIndex < 0 ? undefined : atoms[atomIndex];
            if (atom && atom.start === index && atom.end <= end) {
                push(line.slice(plainFrom, index), marks);
                spans.push({ ...atom.span, marks: [...marks, ...atom.span.marks] });
                index = atom.end;
                plainFrom = index;
                continue;
            }
            const character = line[index];
            const mark = MARKS[character];
            const opens = mark && !marks.includes(mark) && !unclosed.has(character) && !isSpace(line[index + 1]) && line[index + 1] !== character && (index === 0 || !isWordBefore(line, index));
            if (opens) {
                const close = findClose(character, index + 1, end);
                if (close > 0) {
                    push(line.slice(plainFrom, index), marks);
                    walk(index + 1, close, [...marks, mark]);
                    index = close + 1;
                    plainFrom = index;
                    continue;
                }
                unclosed.add(character);
            }
            index += 1;
        }
        push(line.slice(plainFrom, end), marks);
    };

    walk(0, line.length, []);
    return spans;
}

function parseLines(text: string): TextBlock[] {
    const blocks: TextBlock[] = [];
    text.split('\n').forEach((line) => {
        const last = blocks.at(-1);
        const quote = /^> ?(?=\S)(.*)$/.exec(line);
        if (quote) {
            const spans = parseLine(quote[1]);
            if (last?.kind === 'quote') last.spans.push({ text: '\n', marks: [] }, ...spans);
            else blocks.push({ kind: 'quote', spans });
            return;
        }
        const bullet = /^[*-] +(?=\S)(.*)$/.exec(line);
        if (bullet) {
            const spans = parseLine(bullet[1]);
            if (last?.kind === 'bullets') last.items.push(spans);
            else blocks.push({ kind: 'bullets', items: [spans] });
            return;
        }
        const numbered = /^(\d{1,3})\. +(?=\S)(.*)$/.exec(line);
        if (numbered) {
            const item = { number: Number(numbered[1]), spans: parseLine(numbered[2]) };
            if (last?.kind === 'numbers') last.items.push(item);
            else blocks.push({ kind: 'numbers', items: [item] });
            return;
        }
        const spans = parseLine(line);
        if (last?.kind === 'text') last.spans.push({ text: '\n', marks: [] }, ...spans);
        else blocks.push({ kind: 'text', spans });
    });
    return blocks;
}

export function parseTextFormat(text: string): TextBlock[] {
    const blocks: TextBlock[] = [];
    let cursor = 0;
    for (const match of text.matchAll(CODE_BLOCK_PATTERN)) {
        const code = match[1].replace(/^[^\S\n]*\n/, '').replace(/\n[^\S\n]*$/, '');
        if (!code.trim()) continue;
        const start = match.index ?? 0;
        // The line breaks around the block belong to it.
        const before = text.slice(cursor, start).replace(/\n$/, '');
        if (before) blocks.push(...parseLines(before));
        blocks.push({ kind: 'code', text: code });
        cursor = start + match[0].length;
        if (text[cursor] === '\n') cursor += 1;
    }
    const rest = text.slice(cursor);
    if (rest || blocks.length === 0) blocks.push(...parseLines(rest));
    return blocks;
}

/** Whether the text has any formatting; links alone are not. Cheap for ordinary messages. */
export function hasTextFormat(text: string): boolean {
    if (!/[*_~`]|^(?:>|-|\d{1,3}\.) ?/m.test(text)) return false;
    return parseTextFormat(text).some((block) => block.kind !== 'text' || block.spans.some((span) => span.marks.length > 0));
}

/** The text without its marks, for one-line previews. */
export function stripTextFormat(text: string): string {
    if (!hasTextFormat(text)) return text;
    const join = (spans: TextSpan[]): string => spans.map((span) => span.text).join('');
    return parseTextFormat(text).map((block) => {
        if (block.kind === 'code') return block.text;
        if (block.kind === 'bullets') return block.items.map((item) => `• ${join(item)}`).join('\n');
        if (block.kind === 'numbers') return block.items.map((item) => `${item.number}. ${join(item.spans)}`).join('\n');
        return join(block.spans);
    }).join('\n');
}
