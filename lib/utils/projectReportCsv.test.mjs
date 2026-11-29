import { describe, expect, test } from 'bun:test';

const { projectCsvText, projectReportCsvRows, PROJECT_REPORT_CSV_COLUMNS } = await import('./projectReportCsv.ts');
const appText = await import('./projectExportText.ts');
// The website's report CSV and helpers (pure files; their '@/' imports are type-only).
const { reportToCsv } = await import('../../../lib/projects/ProjectReportCsv.ts');
const webText = await import('../../../lib/projects/ProjectExportText.ts');

const HOSTILE = [
  '=1+1', '+SUM(A1:A2)', '-2+3', '@cmd', '\t=1', '\r=1', '\n=1', ' =HYPERLINK("http://bad")', '﻿=1', '＝1', '＋1', '－1', '＠1',
  '\tplain', 'a,b', 'say "hi"', 'line one\r\nline two', 'line\nbreak', 'emoji 🌱 and ünïcödé', '中文任务', 'plain title', '5-a-side', 'a=b',
];
const FORMULA_START = /^[\s﻿]*[=+\-@＝＋－＠]|^[\t\r\n]/u;

function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  const source = text.replace(/^﻿/, '');
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { cell += '"'; index += 1; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { row.push(cell); cell = ''; } else if (char === '\r' && source[index + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; index += 1; } else cell += char;
  }
  row.push(cell); rows.push(row);
  return rows;
}

const report = {
  generatedAt: '2026-11-27T15:00:00.000Z',
  project: { id: 'p', name: '=cmd|"/C calc"!A0', status: 'active', progress: 40, endDate: '', statusChangedAt: '' },
  modules: { timeline: true, time: true, deliverables: true, registers: true, stakeholders: false },
  truncated: ['tasks'],
  tasks: { total: HOSTILE.length, todo: HOSTILE.length, inProgress: 0, done: 0, overdue: 0, waiting: 0, conflicts: 0, estimateHours: 0,
    rows: HOSTILE.map((title, index) => ({ id: `t${index}`, title, status: 'todo', assignees: [`u${index}`], dueDate: '', milestoneId: '', estimateHours: 0, waiting: false, conflict: false, overdue: false })) },
  milestones: HOSTILE.map((name, index) => ({ id: `m${index}`, name, dueDate: '', completed: false, taskCount: 0, doneCount: 0, sharedWithStakeholders: false })),
  deliverables: { counts: {}, rows: HOSTILE.map((title, index) => ({ id: `d${index}`, title, status: 'draft', milestoneId: '', dueDate: '', revision: 1, ownerId: `u${index}` })) },
  registers: {
    risks: { open: 0, rows: HOSTILE.map((title, index) => ({ id: `r${index}`, title, status: 'open', likelihood: 'low', impact: 'low', score: 1, ownerId: `u${index}`, dueDate: '' })) },
    issues: { open: 0, rows: HOSTILE.map((title, index) => ({ id: `i${index}`, title, status: 'open', severity: 'low', ownerId: `u${index}`, dueDate: '' })) },
    changeRequests: { counts: { '=bad': 1 } }, decisions: 2,
  },
  time: { scope: 'team', totalMinutes: 90, byTask: [], byMember: HOSTILE.map((_, index) => ({ userId: `u${index}`, minutes: index })) },
  outcome: { summary: '@SUM(1)', beneficiaries: '', results: '', lessons: '', acceptedCount: 1, recordedAt: '', recordedBy: 'u0' },
};
const nameOf = (uid) => HOSTILE[Number(uid.slice(1))] ?? '';

describe('app report CSV', () => {
  test('every cell reads back without a formula start, and every row has the four columns', () => {
    const parsed = parseCsv(projectCsvText(PROJECT_REPORT_CSV_COLUMNS, projectReportCsvRows(report, nameOf)));
    expect(parsed[0]).toEqual(['Section', 'Item', 'Detail', 'Value']);
    for (const row of parsed) expect(row.length).toBe(4);
    for (const cell of parsed.flat()) expect(FORMULA_START.test(cell)).toBe(false);
    expect(parsed[1]).toEqual(['Project', `'=cmd|"/C calc"!A0`, 'Status active', '40%']);
    expect(parsed.some((row) => row[0] === 'Change requests' && row[1] === `'=bad`)).toBe(true);
    expect(parsed.some((row) => row[0] === 'Outcome' && row[3] === `'@SUM(1)`)).toBe(true);
    expect(parsed.at(-1)).toEqual(['Note', 'Report limited', 'Partial counts for tasks', '']);
  });

  test('the app and the website give the same literal text for each contributor value', () => {
    const app = parseCsv(projectCsvText(PROJECT_REPORT_CSV_COLUMNS, projectReportCsvRows(report, nameOf)));
    const web = parseCsv(reportToCsv(report, nameOf));
    const appItems = new Set(app.map((row) => row[1]));
    const webCells = new Set(web.flat());
    for (const value of HOSTILE) {
      const literal = webText.projectSpreadsheetText(value);
      expect(appText.projectSpreadsheetText(value)).toBe(literal);
      expect(appItems.has(literal)).toBe(true);
      expect(webCells.has(literal)).toBe(true);
    }
    expect(appItems.has(`'=cmd|"/C calc"!A0`)).toBe(true);
    expect(webCells.has(`'=cmd|"/C calc"!A0`)).toBe(true);
  });

  test('quotes are doubled and the file starts with a byte-order mark and uses CRLF', () => {
    const text = projectCsvText([{ header: 'A "quoted" header', key: 'a' }], [{ a: 'x "y"' }, {}]);
    expect(text).toBe('﻿"A ""quoted"" header"\r\n"x ""y"""\r\n""');
  });
});
