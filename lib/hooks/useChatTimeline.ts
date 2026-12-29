import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type ChatTimelineMode = 'live' | 'detached';

type TimelineRange<TMessage> = { messages: TMessage[]; cursor: string | null; hasMore: boolean };
type TimelineWindow<TMessage> = { messages: TMessage[]; targetId: string; olderCursor: string | null; hasOlder: boolean; newerCursor: string | null; hasNewer: boolean };

/** Where a chat's messages come from. Keep the object stable (useMemo): a new one means another chat and starts over. */
export type ChatTimelineSource<TMessage, TTarget> = {
  /** Used in log lines, e.g. 'useSimpleChatMessages'. */
  name: string;
  /** False until the chat is known; nothing loads yet. */
  isReady: boolean;
  getId: (message: TMessage) => string;
  /** One list, oldest first. */
  merge: (current: TMessage[], incoming: TMessage[]) => TMessage[];
  /** Applies changes only to messages already shown. */
  updateShown: (current: TMessage[], incoming: TMessage[]) => TMessage[];
  /** Whether messages can be missing between the ones shown and the newest ones. Then the list starts again from the newest. */
  hasGap?: (shown: TMessage[], newest: TMessage[]) => boolean;
  /** Not saved on the server yet; it stays when the list starts again. */
  isUnsent?: (message: TMessage) => boolean;
  /** Whether it is from someone else, for the "new messages" count while reading older ones. */
  isIncoming: (message: TMessage) => boolean;
  /** Whether it stays after deleting the chat up to this time (milliseconds). */
  isNewerThan: (message: TMessage, clearedAt: number) => boolean;
  loadCached: () => Promise<TimelineRange<TMessage> | null>;
  keepLatest: (range: TimelineRange<TMessage>) => Promise<void>;
  loadLatest: () => Promise<TimelineRange<TMessage>>;
  loadOlder: (cursor: string) => Promise<TimelineRange<TMessage>>;
  loadNewer: (cursor: string) => Promise<TimelineRange<TMessage>>;
  loadWindow: (target: TTarget) => Promise<TimelineWindow<TMessage> | null>;
  loadMessage: (message: TMessage) => Promise<TMessage | null>;
  /** `removedIds`: messages that no longer exist at all. */
  subscribe: (onMessages: (messages: TMessage[], removedIds?: string[]) => void) => () => void;
  isOfflineError: (error: unknown) => boolean;
  describeError: (error: unknown) => string;
};

/**
 * The messages on screen, oldest first. "live" follows the newest messages; "detached" is a window around a
 * message the reader jumped to (a reply's original) that isn't connected to the newest messages yet.
 */
type ChatTimeline<TMessage> = {
  messages: TMessage[];
  mode: ChatTimelineMode;
  olderCursor: string | null;
  hasOlder: boolean;
  newerCursor: string | null;
  hasNewer: boolean;
  /** Changes whenever the whole list is replaced (a jump or going back to the latest), so the list re-anchors. */
  windowKey: number;
  /** The message a jump loaded the window around. */
  targetId: string | null;
  /** Newest-message ids already known when the reader jumped away, so only messages after that are counted. */
  liveIdsAtDetach: string[];
};

export type ChatTimelineResult<TMessage, TTarget> = {
  messages: TMessage[];
  loading: boolean;
  errorMessage: string | null;
  mode: ChatTimelineMode;
  windowKey: number;
  windowTargetId: string | null;
  hasOlder: boolean;
  hasNewer: boolean;
  loadingOlder: boolean;
  loadingNewer: boolean;
  /** Messages from other people that arrived while a jumped-to window is shown. */
  newWhileDetached: number;
  reload: () => Promise<void>;
  loadOlder: () => Promise<void>;
  loadNewer: () => Promise<void>;
  /** Loads the messages around the target. Resolves to the target's id, or null when it no longer exists. */
  jumpToMessage: (target: TTarget) => Promise<string | null>;
  refreshMessage: (message: TMessage) => Promise<void>;
  addMessage: (message: TMessage) => void;
  /** Changes one message on screen at once (before the server answers). */
  patchMessage: (messageId: string, update: (message: TMessage) => TMessage) => void;
  /** Takes a message off the screen by id (a sending copy whose send failed). */
  removeMessage: (messageId: string) => void;
  /** After deleting the chat: takes everything up to that time (ms) off the screen and keeps newer messages. */
  clearMessages: (clearedAt: number | null) => void;
  /** Every message that has arrived here, on screen or not. */
  loadedMessages: () => TMessage[];
};

const KEEP_DELAY_MS = 500;

const emptyTimeline = <TMessage>(): ChatTimeline<TMessage> => ({
  messages: [],
  mode: 'live',
  olderCursor: null,
  hasOlder: false,
  newerCursor: null,
  hasNewer: false,
  windowKey: 0,
  targetId: null,
  liveIdsAtDetach: [],
});

/** Paging, live updates and jumps of one chat's messages, for 1:1 chats and community chats. */
export function useChatTimeline<TMessage, TTarget>(source: ChatTimelineSource<TMessage, TTarget>): ChatTimelineResult<TMessage, TTarget> {
  const [timeline, setTimeline] = useState<ChatTimeline<TMessage>>(emptyTimeline);
  const [liveMessages, setLiveMessages] = useState<TMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadingNewer, setLoadingNewer] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Bumped whenever the list is replaced, so pages requested for an earlier list are dropped.
  const generationRef = useRef(0);
  const olderInFlightRef = useRef(false);
  const newerInFlightRef = useRef(false);
  const latestLiveRef = useRef<TMessage[]>([]);
  const latestLoadsRef = useRef(0);
  // Messages are missing from the list, until the newest ones were loaded again.
  const hasGapRef = useRef(false);
  const timelineRef = useRef(timeline);
  useEffect(() => { timelineRef.current = timeline; }, [timeline]);

  const showLatest = useCallback(async (extraMessages: TMessage[] = []) => {
    if (!source.isReady) return;
    generationRef.current += 1;
    const generation = generationRef.current;
    latestLoadsRef.current += 1;
    setLoading(true);
    setErrorMessage(null);
    // Show the messages saved on this phone straight away (when the screen is still empty), then the fresh ones.
    let showedSaved = false;
    if (extraMessages.length === 0) {
      const saved = await source.loadCached().catch(() => null);
      if (generation !== generationRef.current) {
        latestLoadsRef.current -= 1;
        return;
      }
      if (saved && saved.messages.length > 0) {
        showedSaved = true;
        setTimeline((current) => (current.messages.length > 0 ? current : {
          ...emptyTimeline<TMessage>(),
          messages: source.merge(saved.messages, latestLiveRef.current),
          olderCursor: saved.cursor,
          hasOlder: saved.hasMore,
        }));
        setLoading(false);
      }
    }
    try {
      const latest = await source.loadLatest();
      if (generation !== generationRef.current) return;
      hasGapRef.current = false;
      void source.keepLatest(latest).catch(() => undefined);
      const messages = source.merge(source.merge(latest.messages, latestLiveRef.current), extraMessages);
      setTimeline((current) => ({
        ...emptyTimeline<TMessage>(),
        messages,
        olderCursor: latest.cursor,
        hasOlder: latest.hasMore,
        windowKey: current.mode === 'detached' ? current.windowKey + 1 : current.windowKey,
      }));
    } catch (error: unknown) {
      // No connection: keep what is on screen (saved messages, or an empty chat) so the person can still write;
      // the live listener fills in the rest once the phone is back online.
      if (source.isOfflineError(error)) {
        if (generation === generationRef.current) hasGapRef.current = true;
        return;
      }
      console.error(`[${source.name}.showLatest] Error:`, error);
      if (!showedSaved) setErrorMessage(source.describeError(error));
    } finally {
      latestLoadsRef.current -= 1;
      setLoading(false);
    }
  }, [source]);

  /** Starts the list again from the newest messages, without the loading screen. When it fails, the next live update tries again. */
  const closeGap = useCallback(async () => {
    if (latestLoadsRef.current > 0) return;
    const generation = generationRef.current;
    latestLoadsRef.current += 1;
    try {
      const latest = await source.loadLatest();
      if (generation !== generationRef.current) return;
      // Pages asked for by the earlier list are dropped.
      generationRef.current += 1;
      hasGapRef.current = false;
      void source.keepLatest(latest).catch(() => undefined);
      setTimeline((current) => (current.mode === 'detached' ? current : {
        ...emptyTimeline<TMessage>(),
        messages: source.merge(source.merge(latest.messages, latestLiveRef.current), current.messages.filter((message) => source.isUnsent?.(message))),
        olderCursor: latest.cursor,
        hasOlder: latest.hasMore,
        windowKey: current.windowKey + 1,
      }));
    } catch (error: unknown) {
      if (!source.isOfflineError(error)) console.error(`[${source.name}.closeGap] Error:`, error);
    } finally {
      latestLoadsRef.current -= 1;
    }
  }, [source]);

  useEffect(() => {
    if (!source.isReady) return;
    latestLiveRef.current = [];
    hasGapRef.current = false;
    setLiveMessages([]);
    setTimeline(emptyTimeline<TMessage>());
    void showLatest();
    return source.subscribe((incomingMessages, removedIds = []) => {
      latestLiveRef.current = incomingMessages;
      setLiveMessages(incomingMessages);
      if (removedIds.length > 0) {
        const removed = new Set(removedIds);
        setTimeline((current) => ({ ...current, messages: current.messages.filter((message) => !removed.has(source.getId(message))) }));
      }
      if (incomingMessages.length === 0) return;
      const shown = timelineRef.current;
      if (source.hasGap && shown.mode === 'live') {
        if (source.hasGap(shown.messages, incomingMessages)) hasGapRef.current = true;
        if (hasGapRef.current) void closeGap();
      }
      setTimeline((current) => (current.mode === 'live'
        ? { ...current, messages: source.merge(current.messages, incomingMessages) }
        : { ...current, messages: source.updateShown(current.messages, incomingMessages) }));
    });
  }, [closeGap, showLatest, source]);

  const { olderCursor, hasOlder, newerCursor, hasNewer } = timeline;

  // What was sent and received since the chat was opened is on the phone too, for the next time it opens without a connection.
  useEffect(() => {
    if (!source.isReady || loading || timeline.mode !== 'live' || timeline.messages.length === 0) return;
    const { messages } = timeline;
    const timer = setTimeout(() => {
      if (hasGapRef.current || latestLoadsRef.current > 0) return;
      void source.keepLatest({ messages, cursor: olderCursor, hasMore: hasOlder }).catch(() => undefined);
    }, KEEP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hasOlder, loading, olderCursor, source, timeline]);

  const loadOlder = useCallback(async () => {
    if (!source.isReady || olderInFlightRef.current || !hasOlder || !olderCursor) return;
    olderInFlightRef.current = true;
    setLoadingOlder(true);
    const generation = generationRef.current;
    try {
      const page = await source.loadOlder(olderCursor);
      if (generation !== generationRef.current) return;
      setTimeline((current) => ({
        ...current,
        messages: source.merge(current.messages, page.messages),
        olderCursor: page.cursor,
        hasOlder: page.hasMore,
      }));
    } catch (error: unknown) {
      console.error(`[${source.name}.loadOlder] Error:`, error);
    } finally {
      olderInFlightRef.current = false;
      setLoadingOlder(false);
    }
  }, [hasOlder, olderCursor, source]);

  const loadNewer = useCallback(async () => {
    if (!source.isReady || newerInFlightRef.current || !hasNewer || !newerCursor) return;
    newerInFlightRef.current = true;
    setLoadingNewer(true);
    const generation = generationRef.current;
    try {
      const page = await source.loadNewer(newerCursor);
      if (generation !== generationRef.current) return;
      setTimeline((current) => {
        const messages = source.merge(current.messages, page.messages);
        if (page.hasMore) return { ...current, messages, newerCursor: page.cursor, hasNewer: true };
        // Caught up with the newest messages: follow them live again.
        return {
          ...current,
          messages: source.merge(messages, latestLiveRef.current),
          mode: 'live',
          newerCursor: null,
          hasNewer: false,
          liveIdsAtDetach: [],
        };
      });
    } catch (error: unknown) {
      console.error(`[${source.name}.loadNewer] Error:`, error);
    } finally {
      newerInFlightRef.current = false;
      setLoadingNewer(false);
    }
  }, [hasNewer, newerCursor, source]);

  const jumpToMessage = useCallback(async (target: TTarget): Promise<string | null> => {
    if (!source.isReady) return null;
    generationRef.current += 1;
    const generation = generationRef.current;
    const messageWindow = await source.loadWindow(target);
    if (!messageWindow) return null;
    if (generation !== generationRef.current) return messageWindow.targetId;
    const reachedLatest = !messageWindow.hasNewer;
    setTimeline((current) => ({
      messages: reachedLatest ? source.merge(messageWindow.messages, latestLiveRef.current) : messageWindow.messages,
      mode: reachedLatest ? 'live' : 'detached',
      olderCursor: messageWindow.olderCursor,
      hasOlder: messageWindow.hasOlder,
      newerCursor: reachedLatest ? null : messageWindow.newerCursor,
      hasNewer: !reachedLatest,
      windowKey: current.windowKey + 1,
      targetId: messageWindow.targetId,
      liveIdsAtDetach: reachedLatest ? [] : latestLiveRef.current.map(source.getId),
    }));
    return messageWindow.targetId;
  }, [source]);

  const patchMessage = useCallback((messageId: string, update: (message: TMessage) => TMessage) => {
    setTimeline((current) => ({
      ...current,
      messages: current.messages.map((candidate) => (source.getId(candidate) === messageId ? update(candidate) : candidate)),
    }));
  }, [source]);

  const refreshMessage = useCallback(async (message: TMessage) => {
    if (!source.isReady) return;
    try {
      const refreshed = await source.loadMessage(message);
      if (refreshed) patchMessage(source.getId(message), () => refreshed);
    } catch (error: unknown) {
      console.error(`[${source.name}.refreshMessage] Error:`, error);
    }
  }, [patchMessage, source]);

  const addMessage = useCallback((message: TMessage) => {
    if (timeline.mode === 'detached') {
      // Sending while reading old messages goes back to the newest messages, like WhatsApp.
      void showLatest([message]);
      return;
    }
    setTimeline((current) => ({ ...current, messages: source.merge(current.messages, [message]) }));
  }, [showLatest, source, timeline.mode]);

  const newWhileDetached = useMemo(() => {
    if (timeline.mode !== 'detached') return 0;
    const known = new Set(timeline.liveIdsAtDetach);
    return liveMessages.filter((message) => source.isIncoming(message) && !known.has(source.getId(message))).length;
  }, [liveMessages, source, timeline.liveIdsAtDetach, timeline.mode]);

  return {
    messages: timeline.messages,
    loading,
    errorMessage,
    mode: timeline.mode,
    windowKey: timeline.windowKey,
    windowTargetId: timeline.targetId,
    hasOlder,
    hasNewer,
    loadingOlder,
    loadingNewer,
    newWhileDetached,
    reload: useCallback(() => showLatest(), [showLatest]),
    loadOlder,
    loadNewer,
    jumpToMessage,
    refreshMessage,
    addMessage,
    patchMessage,
    removeMessage: useCallback((messageId: string) => setTimeline((current) => ({
      ...current,
      messages: current.messages.filter((message) => source.getId(message) !== messageId),
    })), [source]),
    loadedMessages: useCallback(() => [...timeline.messages, ...latestLiveRef.current], [timeline.messages]),
    clearMessages: useCallback((clearedAt: number | null) => {
      // Pages requested before the delete must not bring its messages back.
      generationRef.current += 1;
      const isNewer = (message: TMessage): boolean => clearedAt !== null && source.isNewerThan(message, clearedAt);
      const newerMessages = latestLiveRef.current.filter(isNewer);
      latestLiveRef.current = newerMessages;
      setTimeline((current) => ({
        ...emptyTimeline<TMessage>(),
        messages: source.merge(current.messages.filter(isNewer), newerMessages),
        windowKey: current.windowKey,
      }));
      // The copy saved on this phone would otherwise show the deleted messages for a moment next time.
      void source.keepLatest({ messages: newerMessages, cursor: null, hasMore: false }).catch(() => undefined);
    }, [source]),
  };
}
