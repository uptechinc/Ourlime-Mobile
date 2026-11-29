import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommunityTaskConversionInput, CommunityTaskConversionResult, CommunityTaskProjectPage } from '@/lib/types/communityTaskConversion';
import type { CommunitySourceConsentInput, CommunitySourceConsentResult } from '@/lib/types/communitySourceConsent';
import { httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import { getFunctions } from 'firebase/functions';
import { nativeSessionService } from '@/lib/services/NativeSessionService';
import { contentDraftService } from '@/lib/services/ContentDraftService';

type TaskResult = { projectId: string; taskId: string };
/** `direct` converts the member's own discussion; `request` asks another author for consent before any task exists. */
export type CommunityTaskConversionMode = 'direct' | 'request';

async function call(input: CommunityTaskConversionInput | CommunitySourceConsentInput, userId: string): Promise<CommunityTaskConversionResult | CommunitySourceConsentResult> {
  await nativeSessionService.ensure(userId);
  const result = await httpsCallable<CommunityTaskConversionInput | CommunitySourceConsentInput, CommunityTaskConversionResult | CommunitySourceConsentResult>(getFunctions(app), 'manageCommunityTaskConversion')(input);
  nativeSessionService.assertOwner(userId);
  return result.data;
}

export function useCommunityTaskConversion(communityId: string, postId: string, userId: string, mode: CommunityTaskConversionMode = 'direct') {
  const [projects, setProjects] = useState<CommunityTaskProjectPage['projects']>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TaskResult | null>(null);
  const [requested, setRequested] = useState(false);
  const live = useRef(false);
  const running = useRef(false);
  const loadedFirst = useRef<Promise<CommunityTaskConversionResult | CommunitySourceConsentResult> | null>(null);
  const request = useRef({ key: '', id: '' });

  const load = useCallback(async (after?: string) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    const input = { action: 'list_projects', communityId, postId, ...(after ? { cursor: after } : {}) } as const;
    try {
      const pending = after ? call(input, userId) : loadedFirst.current ?? call(input, userId);
      if (!after) loadedFirst.current = pending;
      const data = await pending;
      if (!live.current || !('projects' in data)) return;
      setProjects((previous) => after ? [...new Map([...previous, ...data.projects].map((project) => [project.id, project])).values()] : data.projects);
      setCursor(data.cursor);
      setLoaded(true);
    } catch (cause: unknown) {
      if (live.current) setError(cause instanceof Error ? cause.message : 'Could not load projects.');
    } finally {
      if (live.current) {
        loadedFirst.current = null;
        running.current = false;
        setBusy(false);
      }
    }
  }, [communityId, postId, userId]);

  useEffect(() => {
    live.current = true;
    void load();
    return () => { live.current = false; running.current = false; };
  }, [load]);

  const canSubmit = Boolean(title.trim() && projectId && consent && !busy);
  const save = async () => {
    if (!canSubmit || running.current) return;
    running.current = true;
    setBusy(true);
    setSaving(true);
    setError('');
    try {
      const key = JSON.stringify([projectId, title.trim(), description.trim()]);
      if (request.current.key !== key) request.current = { key, id: await contentDraftService.newId() };
      if (mode === 'request') {
        const data = await call({ action: 'request_source', communityId, postId, projectId, title, description, consent: true, operationId: request.current.id }, userId);
        if (live.current && 'status' in data) setRequested(true);
      } else {
        const data = await call({ action: 'create', communityId, postId, projectId, title, description, consent: true, operationId: request.current.id }, userId);
        if (live.current && 'taskId' in data) setResult(data);
      }
    } catch (cause: unknown) {
      if (live.current) setError(cause instanceof Error ? cause.message : (mode === 'request' ? 'Could not send the request.' : 'Could not create the task.'));
    } finally {
      if (live.current) { running.current = false; setBusy(false); setSaving(false); }
    }
  };

  return { projects, cursor, loaded, projectId, setProjectId: (value: string) => { setProjectId(value); setConsent(false); },
    title, setTitle, description, setDescription, consent, setConsent, busy, saving, error, result, requested, canSubmit, load, save };
}
