import { projectSpreadsheetText } from '@/lib/utils/projectExportText';

const NUMBER = /^-?\d+(?:[.,]\d+)*%?$/;

/** A cell a spreadsheet keeps as text: what it would run as a formula gets a quote in front. A plain negative number stays one. */
export function spreadsheetText(value: string): string {
  return NUMBER.test(value) ? value : projectSpreadsheetText(value);
}
