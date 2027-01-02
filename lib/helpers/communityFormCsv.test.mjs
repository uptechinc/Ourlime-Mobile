import { describe, expect, test } from 'bun:test';

const { communityFormCsv, communityFormCsvName } = await import('./communityFormCsv.ts');

const field = (id, label, type = 'short_text') => ({ id, label, type, required: false, options: [] });
const form = { title: 'Trip sign-up', fields: [field('a', 'Food'), field('b', 'Seats', 'number'), field('c', 'Days', 'multi_choice'), field('d', 'Driving', 'checkbox')] };

describe('communityFormCsv', () => {
  test('writes one column per question and quotes every value', () => {
    const csv = communityFormCsv(form, [{ userId: '1', name: 'Ana "A" Lee', submittedAt: '2027-01-01T00:00:00.000Z', answers: { a: 'Rice, peas', b: -2, c: ['Mon', 'Tue'], d: true } }]);
    expect(csv).toBe('"Name","Submitted","Food","Seats","Days","Driving"\r\n"Ana ""A"" Lee","2027-01-01T00:00:00.000Z","Rice, peas","-2","Mon; Tue","Yes"');
  });

  test('keeps formulas as text and leaves missing answers empty', () => {
    const rows = ['=1+1', '+1868', '-x', '@me', ' =2'].map((a, index) => ({ userId: String(index), name: 'Kai', submittedAt: null, answers: { a } }));
    const lines = communityFormCsv({ title: 'x', fields: [field('a', 'Q')] }, rows).split('\r\n').slice(1);
    expect(lines).toEqual(['=1+1', '+1868', '-x', '@me', ' =2'].map((text) => `"Kai","","'${text}"`));
    expect(communityFormCsv({ title: 'x', fields: [field('a', 'Q')] }, [{ userId: '1', name: '=HYPERLINK()', submittedAt: null, answers: {} }])).toContain('"\'=HYPERLINK()","",""');
  });
});

test('communityFormCsvName makes a safe file name', () => {
  expect(communityFormCsvName('Trip: sign-up!')).toBe('trip-sign-up-responses.csv');
  expect(communityFormCsvName('???')).toBe('form-responses.csv');
});
