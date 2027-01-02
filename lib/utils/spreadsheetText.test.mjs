import { describe, expect, test } from 'bun:test';
import { spreadsheetText } from './spreadsheetText.ts';

describe('spreadsheetText', () => {
  test('keeps formulas as text', () => {
    for (const text of ['=1+1', '+1 868 555 0100', '-2+3', '@SUM(A1)', '  =1', '\t=1', '\rx', '=HYPERLINK("http://a","b")']) {
      expect(spreadsheetText(text)).toBe(`'${text}`);
    }
  });

  test('leaves ordinary text and numbers alone', () => {
    for (const text of ['', 'Trini', 'a=b', '-12', '-1,200.50', '-5%', "'=1"]) expect(spreadsheetText(text)).toBe(text);
  });
});
