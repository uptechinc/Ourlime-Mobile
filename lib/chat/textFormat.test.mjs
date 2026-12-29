import { describe, expect, test } from 'bun:test';
import { hasTextFormat, parseTextFormat, stripTextFormat } from './textFormat.ts';

const spansOf = (text) => parseTextFormat(text).flatMap((block) => (block.kind === 'text' || block.kind === 'quote' ? block.spans : []));
const shown = (text) => spansOf(text).map((span) => (span.marks.length > 0 || span.url ? `[${[...span.marks, ...(span.url ? ['link'] : [])].join('+')}:${span.text}]` : span.text)).join('');

describe('marks', () => {
    test('reads bold, italic, strike and code', () => {
        expect(shown('a *b* _c_ ~d~ `e`')).toBe('a [bold:b] [italic:c] [strike:d] [code:e]');
        expect(shown('*two words*, ok')).toBe('[bold:two words], ok');
    });
    test('marks can be inside each other, but not inside code', () => {
        expect(shown('*a _b_ c*')).toBe('[bold:a ][bold+italic:b][bold: c]');
        expect(shown('`*a*`')).toBe('[code:*a*]');
        expect(shown('*see `x*y`*')).toBe('[bold:see ][bold+code:x*y]');
    });
    test('leaves sums, file names, loose marks and other scripts alone', () => {
        for (const text of ['2*3*4', 'snake_case_name', '*open', '**', '***', '~5 min', 'a * b * c', '``', 'été_x_été']) expect(shown(text)).toBe(text);
        expect(shown('*été*')).toBe('[bold:été]');
    });
    test('a mark does not reach over a line break', () => {
        expect(shown('*a\nb*')).toBe('*a\nb*');
    });
});

describe('links and mentions', () => {
    test('marks inside a link are part of it', () => {
        expect(shown('see https://a.com/x_y_z*b now')).toBe('see [link:https://a.com/x_y_z*b] now');
        expect(shown('_https://a.com/_x_, https://b.com.')).toBe('[italic+link:https://a.com/_x], [link:https://b.com].');
        expect(shown('*https://a.com*')).toBe('[bold+link:https://a.com]');
    });
    test('only http links are links', () => {
        expect(shown('javascript:alert(1) <b>x</b>')).toBe('javascript:alert(1) <b>x</b>');
    });
    test('mentions stay whole', () => {
        expect(shown('*hi @Ana Perez* and @ana_b_c')).toBe('[bold:hi @Ana Perez] and @ana_b_c');
    });
});

describe('blocks', () => {
    test('lists, quotes and code blocks', () => {
        expect(parseTextFormat('Bring:\n- *water*\n- hats\n2. two\n3. three\n> said\n> this\nend').map((block) => block.kind)).toEqual(['text', 'bullets', 'numbers', 'quote', 'text']);
        expect(parseTextFormat('2. two')).toEqual([{ kind: 'numbers', items: [{ number: 2, spans: [{ text: 'two', marks: [] }] }] }]);
        expect(parseTextFormat('a\n```\n*x*\n  y\n```\nb')).toEqual([
            { kind: 'text', spans: [{ text: 'a', marks: [] }] }, { kind: 'code', text: '*x*\n  y' }, { kind: 'text', spans: [{ text: 'b', marks: [] }] },
        ]);
    });
    test('a dash or number without text is not a list', () => {
        expect(parseTextFormat('-5 degrees')[0].kind).toBe('text');
        expect(parseTextFormat('3.5 km')[0].kind).toBe('text');
        expect(parseTextFormat('- ')[0].kind).toBe('text');
    });
    test('keeps empty lines', () => {
        expect(shown('a\n\nb')).toBe('a\n\nb');
    });
});

describe('helpers', () => {
    test('says whether there is formatting', () => {
        expect(hasTextFormat('hello https://a.com/x_y_')).toBe(false);
        expect(hasTextFormat('- a')).toBe(true);
        expect(hasTextFormat('2*3')).toBe(false);
    });
    test('takes the marks off for previews', () => {
        expect(stripTextFormat('*Hi* _all_\n- one')).toBe('Hi all\n• one');
        expect(stripTextFormat('2*3 = 6')).toBe('2*3 = 6');
    });
    test('a long line of loose marks stays fast', () => {
        const start = performance.now();
        parseTextFormat('*a _b ~c `d '.repeat(1700));
        parseTextFormat('*a* '.repeat(5000));
        expect(performance.now() - start).toBeLessThan(500);
    });
});
