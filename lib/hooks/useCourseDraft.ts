import { useEffect, useRef, useState } from 'react';
import { instructorService } from '@/lib/services/InstructorService';
import type { CourseDraftContent, CourseDraftInput, CourseDraftState } from '@/lib/types/courseDraft';
import { withCleanup } from '@/lib/utils/withCleanup';

function requestDraft(input: CourseDraftInput): Promise<CourseDraftState> {
  return instructorService.courseDraft(input);
}

export function useCourseDraft(owner: string | undefined, onRestore: (draft: CourseDraftContent | null) => void) {
  const [loaded, setLoaded] = useState<{ owner: string; state: CourseDraftState } | null>(null);
  const [loading, setLoading] = useState(Boolean(owner));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [version, setVersion] = useState(0);
  const active = useRef(owner);
  const running = useRef(false);
  const mounted = useRef(true);
  const restore = useRef(onRestore);
  active.current = owner;
  restore.current = onRestore;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!owner) return;
    let current = true;
    void withCleanup(requestDraft({ action: 'course_draft_get', editorId: owner }).then((state) => {
      if (!current) return;
      setLoaded({ owner, state });
      if (state.draft || version > 0) restore.current(state.draft);
      setNotice(state.draft ? 'Saved draft restored.' : '');
    }).catch((cause: unknown) => {
      if (current) setError(cause instanceof Error ? cause.message : 'The course draft could not load.');
    }), () => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [owner, version]);

  const state = loaded?.owner === owner ? loaded?.state ?? null : null;
  const isLoading = Boolean(owner && !state && !error) || loading;

  function reload() {
    setLoaded(null);
    setLoading(true);
    setError('');
    setNotice('');
    setVersion((value) => value + 1);
  }

  async function change(build: () => Promise<CourseDraftContent | null>) {
    if (!owner || !state || running.current) return;
    running.current = true;
    setPending(true);
    setError('');
    setNotice('');
    try {
      const draft = await build();
      if (!mounted.current || active.current !== owner) return;
      const next = await requestDraft(draft
        ? { action: 'course_draft_save', editorId: owner, expectedRevision: state.revision, draft }
        : { action: 'course_draft_discard', editorId: owner, expectedRevision: state.revision });
      if (!mounted.current || active.current !== owner) return;
      setLoaded({ owner, state: next });
      if (!draft) restore.current(null);
      setNotice(draft ? 'Draft saved privately.' : 'Draft discarded.');
    } catch (cause: unknown) {
      if (mounted.current && active.current === owner) setError(cause instanceof Error ? cause.message : 'The course draft could not be updated.');
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return {
    state, isLoading, pending, error, notice, reload,
    save: (build: () => Promise<CourseDraftContent>) => change(build),
    discard: () => change(async () => null),
  };
}
