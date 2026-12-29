import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { TextSelection } from '@/components/chat/ChatDraftInput';
import { conversationDrafts, type SavedDraft } from '@/components/chat/group/conversation/conversationDrafts';
import { caretAfterEdit, findMentionQuery, insertMention, type MentionQuery, type PickedMention } from '@/components/chat/group/conversation/mentionRules';
import { ChatDraft } from '@/lib/messaging/ChatDraft';

const SAVE_DELAY_MS = 600;

export type MentionDraft = {
  draft: ChatDraft;
  /** The @name being typed, or null. */
  query: MentionQuery | null;
  handleChangeText: (text: string) => void;
  handleSelectionChange: (selection: TextSelection) => void;
  /** Finishes the @name; without a userId it is only text ("@all"). */
  pickMention: (name: string, userId?: string) => void;
  /** What is typed now, with the people picked for it. */
  read: () => SavedDraft;
  /** Replaces what is typed. */
  write: (next: SavedDraft) => void;
};

const isSameQuery = (left: MentionQuery | null, right: MentionQuery | null): boolean => left?.start === right?.start && left?.end === right?.end && left?.query === right?.query;

/** The text being typed with its @names. It is saved on the phone and comes back when the chat opens again. */
export function useMentionDraft(userId: string, chatId: string, isEditing: boolean): MentionDraft {
  const [draft] = useState(() => new ChatDraft());
  const [query, setQuery] = useState<MentionQuery | null>(null);
  const pickedRef = useRef<PickedMention[]>([]);
  const isEditingRef = useRef(isEditing);
  useEffect(() => { isEditingRef.current = isEditing; }, [isEditing]);

  const showQuery = useCallback((next: MentionQuery | null) => setQuery((current) => (isSameQuery(current, next) ? current : next)), []);
  const read = useCallback((): SavedDraft => ({ text: draft.get(), mentions: pickedRef.current }), [draft]);
  const write = useCallback((next: SavedDraft): void => {
    pickedRef.current = next.mentions;
    draft.set(next.text);
    showQuery(null);
  }, [draft, showQuery]);

  useEffect(() => {
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Set while there is something the phone does not have yet. An edit of a sent message is not a draft.
    let unsaved: SavedDraft | null = null;
    const flush = (): void => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (unsaved) void conversationDrafts.save(userId, chatId, unsaved);
      unsaved = null;
    };
    const unsubscribe = draft.subscribe(() => {
      if (isEditingRef.current) return;
      unsaved = read();
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, SAVE_DELAY_MS);
    });
    void conversationDrafts.load(userId, chatId).then((saved) => {
      if (isCurrent && saved && !draft.get() && !isEditingRef.current) write(saved);
    });
    // The phone may end the app any time after it goes to the background, so nothing waits then.
    const appState = AppState.addEventListener('change', (state) => { if (state !== 'active') flush(); });
    return () => {
      isCurrent = false;
      appState.remove();
      unsubscribe();
      flush();
    };
  }, [chatId, draft, read, userId, write]);

  return {
    draft,
    query: isEditing ? null : query,
    read,
    write,
    handleChangeText: useCallback((text: string) => {
      const caret = caretAfterEdit(draft.get(), text);
      draft.set(text);
      showQuery(findMentionQuery(text, caret));
    }, [draft, showQuery]),
    handleSelectionChange: useCallback(({ start, end }: TextSelection) => showQuery(start === end ? findMentionQuery(draft.get(), end) : null), [draft, showQuery]),
    pickMention: useCallback((name: string, pickedId?: string) => {
      if (!query) return;
      if (pickedId) pickedRef.current = [...pickedRef.current, { userId: pickedId, name }];
      draft.set((text) => insertMention(text, query, name));
      showQuery(null);
    }, [draft, query, showQuery]),
  };
}
