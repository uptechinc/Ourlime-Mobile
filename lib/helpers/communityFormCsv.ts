import type { CommunityForm, CommunityFormAnswer, CommunityFormResponse } from '@/lib/types/communityWorkspace';

type CsvForm = Pick<CommunityForm, 'title' | 'fields'>;

const answerText = (answer: CommunityFormAnswer | undefined): string => {
  if (answer === undefined) return '';
  if (Array.isArray(answer)) return answer.join('; ');
  if (typeof answer === 'boolean') return answer ? 'Yes' : 'No';
  return String(answer);
};

/** Text people typed that a spreadsheet would run as a formula gets a quote in front, so it stays text. */
const safeText = (text: string): string => (/^[\s]*[=+\-@]/.test(text) ? `'${text}` : text);
const cell = (text: string): string => `"${text.replace(/"/g, '""')}"`;

/** The same columns as the website's download: name, time sent, then one column per question. */
export function communityFormCsv(form: CsvForm, responses: readonly CommunityFormResponse[]): string {
  const header = ['Name', 'Submitted', ...form.fields.map((field) => safeText(field.label))];
  const rows = responses.map((response) => [
    safeText(response.name),
    response.submittedAt ?? '',
    ...form.fields.map((field) => {
      const answer = response.answers[field.id];
      // A real number may start with a minus.
      return typeof answer === 'number' ? String(answer) : safeText(answerText(answer));
    }),
  ]);
  return [header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n');
}

export const communityFormCsvName = (title: string): string =>
  `${title.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60) || 'form'}-responses.csv`;
