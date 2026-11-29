import { useCallback, useEffect, useRef, useState } from 'react';
import { projectMeetingService as projectMeetingClientService } from '@/lib/services/ProjectMeetingService';
import type { ProjectMeeting, ProjectMeetingConvertResult, ProjectMeetingFieldsInput } from '@/lib/types/projectMeetings';

export type ProjectMeetingsState = {
  /** null until the first answer; false while the server flag is off (the panel then shows nothing). */
  enabled: boolean | null;
  meetings: ProjectMeeting[];
  loading: boolean;
  loadingMore: boolean;
  error: string;
  canCreate: boolean;
  canManage: boolean;
  hasMore: boolean;
};

/**
 * Meeting records for one project (app; website lib/hooks/useProjectMeetings.ts). One bounded page at a time from the server (meeting_list), newest first.
 * Changes reload the first page so revisions and converted items are current.
 */
export function useProjectMeetings(projectId: string) {
  const [state, setState] = useState<ProjectMeetingsState>({ enabled: null, meetings: [], loading: true, loadingMore: false, error: '', canCreate: false, canManage: false, hasMore: false });
  const cursor = useRef<string | null>(null);
  const generation = useRef(0);

  const reload = useCallback(async (): Promise<void> => {
    const request = ++generation.current;
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    try {
      const result = await projectMeetingClientService.list(projectId);
      if (generation.current !== request) return;
      if (!result.enabled) {
        cursor.current = null;
        setState({ enabled: false, meetings: [], loading: false, loadingMore: false, error: '', canCreate: false, canManage: false, hasMore: false });
        return;
      }
      cursor.current = result.cursor;
      setState({ enabled: true, meetings: result.meetings, loading: false, loadingMore: false, error: '', canCreate: result.canCreate, canManage: result.canManage, hasMore: result.cursor !== null });
    } catch (failure: unknown) {
      console.error('[useProjectMeetings.reload] Error:', failure);
      if (generation.current !== request) return;
      setState((previous) => ({ ...previous, loading: false, error: 'Meeting records could not be loaded. Try again.' }));
    }
  }, [projectId]);

  useEffect(() => { void reload(); }, [reload]);

  const loadMore = useCallback(async (): Promise<void> => {
    const from = cursor.current;
    if (!from) return;
    const request = generation.current;
    setState((previous) => ({ ...previous, loadingMore: true, error: '' }));
    try {
      const result = await projectMeetingClientService.list(projectId, from);
      if (generation.current !== request || !result.enabled) return;
      cursor.current = result.cursor;
      setState((previous) => ({
        ...previous, loadingMore: false, hasMore: result.cursor !== null,
        meetings: [...previous.meetings, ...result.meetings.filter((meeting) => !previous.meetings.some((existing) => existing.id === meeting.id))],
      }));
    } catch (failure: unknown) {
      console.error('[useProjectMeetings.loadMore] Error:', failure);
      if (generation.current === request) setState((previous) => ({ ...previous, loadingMore: false, error: 'More meetings could not be loaded.' }));
    }
  }, [projectId]);

  const create = useCallback(async (fields: ProjectMeetingFieldsInput): Promise<void> => {
    await projectMeetingClientService.create(projectId, fields);
    await reload();
  }, [projectId, reload]);

  const update = useCallback(async (meeting: ProjectMeeting, fields: ProjectMeetingFieldsInput): Promise<void> => {
    await projectMeetingClientService.update(projectId, meeting.id, meeting.revision, fields);
    await reload();
  }, [projectId, reload]);

  const remove = useCallback(async (meeting: ProjectMeeting): Promise<void> => {
    await projectMeetingClientService.remove(projectId, meeting.id, meeting.revision);
    await reload();
  }, [projectId, reload]);

  const convert = useCallback(async (meeting: ProjectMeeting, actionItemId: string): Promise<ProjectMeetingConvertResult> => {
    const result = await projectMeetingClientService.convert(projectId, meeting.id, actionItemId);
    await reload();
    return result;
  }, [projectId, reload]);

  return { ...state, reload, loadMore, create, update, remove, convert, isConflict: (error: unknown) => projectMeetingClientService.isConflict(error) };
}
