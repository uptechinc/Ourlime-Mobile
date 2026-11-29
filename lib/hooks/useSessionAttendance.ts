import { useEffect, useRef, useState } from 'react';
import { teachingWorkflowService as attendanceService } from '@/lib/services/TeachingWorkflowService';
import type { AttendanceLearner, AttendanceStatus, SessionAttendance } from '@/lib/types/sessionAttendance';
import { withCleanup } from '@/lib/utils/withCleanup';

const PAGE_SIZE = 20;

export function useSessionAttendance(sessionId: string) {
  const [data, setData] = useState<SessionAttendance | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [request, reload] = useState(0);
  const [includeFormer, setIncludeFormer] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [search, setSearch] = useState('');
  const savingRef = useRef(false);

  useEffect(() => {
    let active = true;
    void withCleanup(attendanceService.getSessionAttendance(sessionId, includeFormer).then((result) => {
      if (active) setData(result);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Attendance could not load.');
    }), () => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [includeFormer, request, sessionId]);

  function refresh() {
    setError('');
    setLoading(true);
    setData(null);
    reload((value) => value + 1);
  }

  function toggleFormer() {
    setLoading(true);
    setError('');
    setShown(PAGE_SIZE);
    setIncludeFormer((current) => !current);
  }

  async function mark(learner: AttendanceLearner, status: AttendanceStatus) {
    if (learner.former || savingRef.current || status === learner.status) return;
    savingRef.current = true;
    setSaving(learner.userId);
    setError('');
    try {
      const revision = await attendanceService.markSessionAttendance(sessionId, learner, status);
      setData((current) => current ? {
        ...current, learners: current.learners.map((entry) => entry.userId === learner.userId ? { ...entry, status, revision } : entry),
      } : current);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Attendance could not be saved. Reload and try again.');
    } finally {
      savingRef.current = false;
      setSaving(null);
    }
  }

  const term = search.trim().toLocaleLowerCase();
  const matching = data?.learners.filter((learner) => learner.displayName.toLocaleLowerCase().includes(term)) ?? [];
  return {
    search, setSearch: (value: string) => { setSearch(value); setShown(PAGE_SIZE); },
    learners: matching.slice(0, shown), hasMore: matching.length > shown, showMore: () => setShown(shown + PAGE_SIZE),
    truncated: data?.truncated ?? false, historyTruncated: data?.historyTruncated ?? false,
    includeFormer, toggleFormer, loading, saving, error, refresh, mark,
  };
}
