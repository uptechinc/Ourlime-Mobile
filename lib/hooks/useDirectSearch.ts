import { useCallback, useEffect, useRef, useState } from 'react';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import { directChatService } from '@/lib/services/DirectChatService';

const TYPING_PAUSE_MS = 400;

type SearchState = { words: string; results: FullMessage[]; cursor: string | null; status: 'loading' | 'more' | 'ready' | 'error' };
export type DirectSearch = Pick<SearchState, 'results' | 'status'> & { hasOlder: boolean; searchOlder: () => void; retry: () => void };

/** Searches a 1:1 chat while the person types, and further back when they ask for it. */
export function useDirectSearch(peerId: string, viewerId: string, text: string): DirectSearch {
  const words = text.trim();
  const [state, setState] = useState<SearchState>({ words: '', results: [], cursor: null, status: 'ready' });
  const requestRef = useRef(0);

  const load = useCallback((cursor: string | null): void => {
    requestRef.current += 1;
    const request = requestRef.current;
    setState((current) => (cursor ? { ...current, status: 'more' } : { words, results: [], cursor: null, status: 'loading' }));
    directChatService.search(peerId, viewerId, words, cursor).then((page) => {
      if (request !== requestRef.current) return;
      setState((current) => ({ words, results: cursor ? [...current.results, ...page.messages] : page.messages, cursor: page.cursor, status: 'ready' }));
    }, (error: unknown) => {
      if (request !== requestRef.current) return;
      console.error('[useDirectSearch] Error:', error);
      setState((current) => ({ ...current, status: 'error' }));
    });
  }, [peerId, viewerId, words]);

  useEffect(() => {
    if (!words) return;
    const timer = setTimeout(() => load(null), TYPING_PAUSE_MS);
    return () => {
      clearTimeout(timer);
      requestRef.current += 1;
    };
  }, [load, words]);

  const isCurrent = state.words === words;
  return {
    results: isCurrent && words ? state.results : [],
    status: !words ? 'ready' : isCurrent ? state.status : 'loading',
    hasOlder: isCurrent && Boolean(words) && state.cursor !== null,
    searchOlder: () => load(state.cursor),
    retry: () => load(null),
  };
}
