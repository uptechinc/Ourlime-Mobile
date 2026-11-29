export const ATTENDANCE_OPTIONS = [
  { value: 'unmarked', label: 'Unmarked' },
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'excused', label: 'Excused' },
] as const;

export type AttendanceStatus = typeof ATTENDANCE_OPTIONS[number]['value'];
export type AttendanceLearner = { userId: string; displayName: string; status: AttendanceStatus; revision: number; former?: boolean };
export type SessionAttendance = { learners: AttendanceLearner[]; truncated: boolean; historyTruncated?: boolean };

export function hasSessionAttendance(session: { kind: string; startsAt: string | null }, now = Date.now()): boolean {
  return session.kind === 'live_class' && Boolean(session.startsAt) && Date.parse(session.startsAt ?? '') <= now;
}
