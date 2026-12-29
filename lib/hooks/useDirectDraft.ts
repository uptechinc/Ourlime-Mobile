import { useCallback, useEffect, useRef } from 'react';
import type { ChatDraft } from '@/lib/messaging/ChatDraft';
import { directDraftService } from '@/lib/services/DirectDraftService';

const SAVE_DELAY_MS = 400;

export type DirectDraftEdit = {
  /** Puts a sent message in the box to edit; what was being typed waits. */
  beginEdit: (text: string) => void;
  /** Puts back what was being typed. */
  endEdit: () => void;
};

/** Keeps the unsent text of a 1:1 chat on this phone, also after the app is closed. */
export function useDirectDraft(draft: ChatDraft, userId: string, friendId: string): DirectDraftEdit {
  /** The text that waits while a sent message is edited, otherwise null. */
  const waitingRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId || !friendId) return;
    let isLeft = false;
    let isLoaded = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const save = (): void => { void directDraftService.save(userId, friendId, waitingRef.current ?? draft.get()); };
    const unsubscribe = draft.subscribe(() => {
      if (waitingRef.current !== null) return;
      clearTimeout(timer);
      // A sent message empties the box: its draft goes at once.
      if (draft.get()) timer = setTimeout(save, SAVE_DELAY_MS);
      else save();
    });
    void directDraftService.load(userId, friendId).then((text) => {
      isLoaded = true;
      if (!isLeft && text && !draft.get() && waitingRef.current === null) draft.set(text);
    });
    return () => {
      isLeft = true;
      clearTimeout(timer);
      unsubscribe();
      // Left before the saved text was read: an empty box says nothing about it.
      if (isLoaded || draft.get()) save();
    };
  }, [draft, friendId, userId]);

  return {
    beginEdit: useCallback((text: string) => {
      waitingRef.current ??= draft.get();
      draft.set(text);
    }, [draft]),
    endEdit: useCallback(() => {
      const waiting = waitingRef.current ?? '';
      waitingRef.current = null;
      draft.set(waiting);
    }, [draft]),
  };
}
