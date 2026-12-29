import { expect, test } from 'bun:test';
const { projectQuickDateRules: rules } = await import('./ProjectQuickDateRules');

test('quick dates use the local day and the coming Monday', () => {
  expect(rules.dates(new Date(2026, 11, 28, 23, 30)).map((date) => date.value)).toEqual(['2026-12-28', '2026-12-29', '2027-01-04']);
  expect(rules.dates(new Date(2027, 0, 3)).map((date) => date.value)).toEqual(['2027-01-03', '2027-01-04', '2027-01-04']);
});
test('reminder times are to come, in order and not repeated', () => {
  const now = new Date(2026, 11, 30, 10);
  const choices = rules.reminders('2027-01-02', now);
  expect(choices.map((choice) => choice.id)).toEqual(['hour', 'evening', 'tomorrow', 'due', 'monday']);
  expect(rules.reminders('2026-12-31', now).map((choice) => choice.id)).toEqual(['hour', 'evening', 'tomorrow', 'monday']);
  expect(rules.reminders('2026-12-01', new Date(2026, 11, 30, 20)).map((choice) => choice.id)).toEqual(['hour', 'tomorrow', 'monday']);
  expect(rules.reminders('', new Date(2027, 0, 3, 20)).map((choice) => choice.id)).toEqual(['hour', 'tomorrow']);
});
