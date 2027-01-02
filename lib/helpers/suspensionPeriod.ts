/** Same lengths as the website's suspension dialog, plus a custom end. */
export type SuspensionPreset = '1_day' | '3_days' | '7_days' | '14_days' | '30_days' | '90_days' | 'custom';

const DAY_MS = 86_400_000;

export const SUSPENSION_PRESETS: readonly { id: SuspensionPreset; label: string; days: number }[] = [
  { id: '1_day', label: '1 day', days: 1 },
  { id: '3_days', label: '3 days', days: 3 },
  { id: '7_days', label: '7 days', days: 7 },
  { id: '14_days', label: '14 days', days: 14 },
  { id: '30_days', label: '30 days', days: 30 },
  { id: '90_days', label: '90 days', days: 90 },
  { id: 'custom', label: 'Custom', days: 0 },
];

/** When the suspension ends, or null while a custom end is missing or already past. */
export function resolveSuspensionEnd(preset: SuspensionPreset, customEnd: Date | null, now: Date = new Date()): Date | null {
  if (preset === 'custom') return customEnd && customEnd.getTime() > now.getTime() ? customEnd : null;
  const days = SUSPENSION_PRESETS.find((option) => option.id === preset)?.days ?? 7;
  return new Date(now.getTime() + days * DAY_MS);
}
