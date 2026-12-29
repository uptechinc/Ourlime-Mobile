import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactElement, type RefObject } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewProps } from 'react-native';
// React's own JSX factory: NativeWind's wrapper drops the ScrollView ref FlashList scrolls with (see app/chat/[id]).
import { jsx as createNativeElement } from 'react/jsx-runtime';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import Icon from 'react-native-vector-icons/Feather';
import TypingIndicator from '@/components/chat/TypingIndicator';
import ConversationMessageRow from '@/components/chat/group/conversation/ConversationMessageRow';
import { NewMessagesLine, TimelineLabel } from '@/components/chat/group/conversation/TimelineLines';
import { firstNameOf, formatDayLabel, type TimelineItem } from '@/components/chat/group/conversation/conversationRules';
import type { ConversationHandlers, ConversationPeople, ConversationRights } from '@/components/chat/group/conversation/conversationTypes';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

/** How far above the newest message the reader must be before "jump to newest" shows. */
const AWAY_DISTANCE = 600;
const LIST_PADDING = { paddingVertical: 8 } as const;

export type TimelineHandle = { scrollToMessage: (messageId: string) => boolean };

type ConversationTimelineProps = {
  handleRef: RefObject<TimelineHandle | null>;
  /** Oldest first, never empty. Give the component a new `key` when the whole window of messages is replaced. */
  items: TimelineItem[];
  /** The message this window was loaded around. */
  targetId: string | null;
  /** Following the newest messages; false in a window of older ones. */
  isLive: boolean;
  hasOlder: boolean;
  loadingOlder: boolean;
  loadingNewer: boolean;
  /** New messages while an older window is shown. */
  newWhileDetached: number;
  chatId: string;
  viewerId: string;
  people: ConversationPeople;
  rights: ConversationRights;
  handlers: ConversationHandlers;
  readUntil: number;
  highlightedId: string | null;
  starredIds: ReadonlySet<string>;
  pinnedIds: readonly string[];
  onLoadOlder: () => void;
  onLoadNewer: () => void;
  onReturnToLatest: () => void;
  /** null: messages are not being chosen. */
  selectedIds: ReadonlySet<string> | null;
  /** Unread messages that mention this person, oldest first. */
  mentionIds: readonly string[];
  onMessagesSeen: (messageIds: readonly string[]) => void;
};

const VIEWABILITY = { itemVisiblePercentThreshold: 50 } as const;
const idsOf = (item: TimelineItem): string[] => (item.kind === 'message' ? (item.album ?? [item.message]).map((message) => message.id) : []);

const renderScrollView = (props: ScrollViewProps): ReactElement<ScrollViewProps> => createNativeElement(ScrollView, props) as ReactElement<ScrollViewProps>;
const keyOf = (item: TimelineItem): string => item.key;
const typeOf = (item: TimelineItem): string => (item.kind === 'message' ? `message:${item.message.type}` : item.kind);

function newestMessageOf(items: readonly TimelineItem[]) {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.kind === 'message') return item.album?.at(-1) ?? item.message;
  }
  return null;
}

/** The messages. It opens at the newest one, follows new ones while the reader is there, and stays put when they are not. */
const ConversationTimeline = memo(function ConversationTimeline({
  handleRef, items, targetId, isLive, hasOlder, loadingOlder, loadingNewer, newWhileDetached, chatId, viewerId, people, rights, handlers, readUntil,
  highlightedId, starredIds, pinnedIds, onLoadOlder, onLoadNewer, onReturnToLatest, selectedIds, mentionIds, onMessagesSeen,
}: ConversationTimelineProps) {
  const { colors } = useAppTheme();
  const listRef = useRef<FlashListRef<TimelineItem>>(null);
  const newest = newestMessageOf(items);
  const newestId = newest?.id ?? null;
  const [firstNewestId] = useState(newestId);
  /** When the reader left the newest messages (its time), or null while they are there. */
  const [awayFrom, setAwayFrom] = useState<number | null>(null);
  // A jumped-to message starts near the top with a line of what came before it; otherwise the list starts at the end.
  const [initialIndex] = useState(() => {
    const target = targetId ? items.findIndex((item) => idsOf(item).includes(targetId)) : -1;
    return target < 0 ? undefined : Math.max(0, target - 1);
  });

  useImperativeHandle(handleRef, () => ({
    scrollToMessage: (messageId) => {
      const index = items.findIndex((item) => idsOf(item).includes(messageId));
      if (index < 0) return false;
      void listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
      return true;
    },
  }), [items]);

  // Sending goes to the newest message, wherever the reader was.
  const sendingId = newest?.localState === 'pending' ? newest.id : null;
  useEffect(() => {
    if (sendingId) listRef.current?.scrollToEnd({ animated: true });
  }, [sendingId]);

  // "Not sent. Tap to retry" makes the row taller, below the edge of the screen.
  const failedId = newest?.localState === 'failed' && newest.id !== firstNewestId ? newest.id : null;
  const isAwayRef = useRef(false);
  useEffect(() => { isAwayRef.current = awayFrom !== null; }, [awayFrom]);
  useEffect(() => {
    if (!failedId || isAwayRef.current) return;
    const timer = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 150);
    return () => clearTimeout(timer);
  }, [failedId]);

  // Rows measured after the first drawing can leave the list short of the newest message, e.g. when it starts again with the keyboard open.
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (settleTimerRef.current) clearTimeout(settleTimerRef.current); }, []);
  const settleAtEnd = useCallback((): void => {
    if (initialIndex !== undefined) return;
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = setTimeout(() => void listRef.current?.scrollToEnd({ animated: false }), 100);
  }, [initialIndex]);
  // A list shorter than the screen has no scroll position to keep: when earlier messages are added above it, it would show the oldest ones.
  const viewHeightRef = useRef(0);
  const contentHeightRef = useRef(0);
  const handleContentSizeChange = useCallback((_width: number, height: number): void => {
    const wasShort = contentHeightRef.current > 0 && contentHeightRef.current <= viewHeightRef.current;
    contentHeightRef.current = height;
    if (isLive && wasShort && height > viewHeightRef.current) settleAtEnd();
  }, [isLive, settleAtEnd]);

  const newestTime = newest?.timestamp ?? 0;
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const isAway = contentSize.height - layoutMeasurement.height - contentOffset.y > AWAY_DISTANCE;
    setAwayFrom((current) => (isAway ? current ?? newestTime : null));
  }, [newestTime]);

  const newCount = useMemo(() => {
    if (!isLive) return newWhileDetached;
    if (awayFrom === null) return 0;
    return items.filter((item) => item.kind === 'message' && item.message.timestamp > awayFrom && item.message.senderId !== viewerId).length;
  }, [awayFrom, isLive, items, newWhileDetached, viewerId]);

  const handleJumpToLatest = (): void => {
    if (isLive) listRef.current?.scrollToEnd({ animated: true });
    else onReturnToLatest();
  };

  const renderItem = useCallback(({ item }: { item: TimelineItem }) => {
    if (item.kind === 'day') return <TimelineLabel isHeading>{formatDayLabel(item.timestamp)}</TimelineLabel>;
    if (item.kind === 'new') return <NewMessagesLine />;
    if (item.kind === 'system') return <TimelineLabel>{item.message.message}</TimelineLabel>;
    if (item.kind === 'typing') {
      return <TypingIndicator people={item.userIds.map((userId) => ({ userId, firstName: firstNameOf(people.get(userId)?.name ?? ''), profileImage: people.get(userId)?.image }))} />;
    }
    const { message, album } = item;
    const lastMessage = album?.at(-1) ?? message;
    return (
      <ConversationMessageRow
        // FlashList reuses rows; a menu or player opened on one message must not carry over to another.
        key={message.id}
        message={message}
        album={album}
        isSelecting={selectedIds !== null}
        isSelected={selectedIds?.has(message.id) ?? false}
        chatId={chatId}
        viewerId={viewerId}
        people={people}
        rights={rights}
        handlers={handlers}
        isFirstOfRun={item.isFirstOfRun}
        isLastOfRun={item.isLastOfRun}
        isRead={lastMessage.timestamp <= readUntil}
        isHighlighted={highlightedId !== null && idsOf(item).includes(highlightedId)}
        isStarred={idsOf(item).every((id) => starredIds.has(id))}
        isPinned={pinnedIds.includes(message.id)}
        isEntering={isLive && !album && message.id === newestId && message.id !== firstNewestId}
      />
    );
  }, [chatId, firstNewestId, handlers, highlightedId, isLive, newestId, people, pinnedIds, readUntil, rights, selectedIds, starredIds, viewerId]);

  const handleViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { item: TimelineItem }[] }) => onMessagesSeen(viewableItems.flatMap(({ item }) => idsOf(item))), [onMessagesSeen]);

  const position = useMemo(() => ({ startRenderingFromBottom: true, animateAutoScrollToBottom: false, autoscrollToBottomThreshold: isLive ? 0.2 : -1 }), [isLive]);
  const isJumpShown = !isLive || awayFrom !== null;

  return (
    <View style={styles.fill}>
      <FlashList
        ref={listRef}
        data={items}
        renderItem={renderItem}
        keyExtractor={keyOf}
        getItemType={typeOf}
        initialScrollIndex={initialIndex}
        maintainVisibleContentPosition={position}
        renderScrollComponent={renderScrollView}
        contentContainerStyle={LIST_PADDING}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onLoad={settleAtEnd}
        onLayout={(event) => { viewHeightRef.current = event.nativeEvent.layout.height; }}
        onContentSizeChange={handleContentSizeChange}
        onScroll={handleScroll}
        onViewableItemsChanged={handleViewableItemsChanged}
        viewabilityConfig={VIEWABILITY}
        onStartReached={onLoadOlder}
        onStartReachedThreshold={0.6}
        onEndReached={onLoadNewer}
        onEndReachedThreshold={0.6}
        ListHeaderComponent={hasOlder ? (
          <View style={styles.edge}>
            {loadingOlder ? <ActivityIndicator accessibilityLabel="Loading earlier messages" color={colors.accent} /> : (
              <Pressable accessibilityRole="button" onPress={onLoadOlder} style={styles.earlier}><Text style={{ color: colors.accentText, fontSize: 13, fontWeight: '700' }}>Show earlier messages</Text></Pressable>
            )}
          </View>
        ) : null}
        ListFooterComponent={loadingNewer ? <View style={styles.edge}><ActivityIndicator accessibilityLabel="Loading newer messages" color={colors.accent} /></View> : null}
      />
      {mentionIds.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Go to a message that mentions you, ${mentionIds.length} unread`}
          onPress={() => handlers.goToMessage(mentionIds[0])}
          style={[styles.jump, { bottom: isJumpShown ? 68 : 12, backgroundColor: colors.elevated, borderColor: colors.border }]}
        >
          <Icon name="at-sign" size={20} color={colors.accentText} />
          <View style={styles.badge}><Text style={styles.badgeText}>{mentionIds.length > 99 ? '99+' : mentionIds.length}</Text></View>
        </Pressable>
      ) : null}
      {isJumpShown ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={newCount > 0 ? `Jump to newest message, ${newCount} new` : 'Jump to newest message'}
          onPress={handleJumpToLatest}
          style={[styles.jump, { backgroundColor: colors.elevated, borderColor: colors.border }]}
        >
          <Icon name="chevrons-down" size={20} color={colors.text} />
          {newCount > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{newCount > 99 ? '99+' : newCount}</Text></View> : null}
        </Pressable>
      ) : null}
    </View>
  );
});

export default ConversationTimeline;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  edge: { height: 44, alignItems: 'center', justifyContent: 'center' },
  earlier: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  jump: { position: 'absolute', right: 12, bottom: 12, width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  badge: { position: 'absolute', top: -8, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, backgroundColor: '#047857', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
});
