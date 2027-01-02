import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Clipboard, KeyboardAvoidingView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MessageCircle, WifiOff } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';
import { ChatConversationSkeleton } from '@/components/chat/ChatSkeletons';
import ConversationComposer from '@/components/chat/group/conversation/ConversationComposer';
import ConversationDialogs from '@/components/chat/group/conversation/ConversationDialogs';
import ConversationHeader, { ConversationSearchHeader } from '@/components/chat/group/conversation/ConversationHeader';
import ConversationSearch from '@/components/chat/group/conversation/ConversationSearch';
import ConversationTimeline from '@/components/chat/group/conversation/ConversationTimeline';
import JoinCallPrompt from '@/components/chat/group/conversation/JoinCallPrompt';
import MessageSelectionBar, { MessageSelectionHeader } from '@/components/chat/group/conversation/MessageSelectionBar';
import OngoingCallBar from '@/components/chat/group/conversation/OngoingCallBar';
import { canHaveJoinRequests } from '@/lib/types/groupChat';
import JoinRequestsBar from '@/components/chat/group/conversation/JoinRequestsBar';
import PinnedMessagesBar from '@/components/chat/group/conversation/PinnedMessagesBar';
import { canForwardMessage, describeGroupMessage } from '@/components/chat/group/conversation/conversationRules';
import { useConversation, type Conversation } from '@/components/chat/group/conversation/useConversation';
import { ProjectEmptyState } from '@/components/projectManagement/ProjectUiParts';
import { siblingGroups, textToCopy } from '@/lib/chat/groupMessageFeatures';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { communityChatsRoute, groupChatInfoRoute } from '@/lib/navigation/groupChatRoutes';
import { sharedPostPresentationService } from '@/lib/services/SharedPostPresentationService';
import { voiceNotePlaybackService } from '@/lib/services/VoiceNotePlaybackService';

type GroupConversationScreenProps = {
  chatId: string;
  userId: string;
  /** Opens at this message instead of the newest. */
  openMessageId?: string;
  /** Asks whether to join this call: the person came from its notification. */
  openCallId?: string;
  /** Differs each time a message or a call is opened, also the same one. */
  openedAt?: string;
};

/** A community chat. Use a new `key` for another chat or person. */
export default function GroupConversationScreen(props: GroupConversationScreenProps) {
  const [attempt, setAttempt] = useState(0);
  return <ConversationContent key={attempt} {...props} onRetry={() => setAttempt((count) => count + 1)} />;
}

function ConversationContent({ chatId, userId, openMessageId = '', openCallId = '', openedAt = '', onRetry }: GroupConversationScreenProps & { onRetry: () => void }) {
  const router = useRouter();
  const { colors, isDark } = useAppTheme();
  const conversation = useConversation(chatId, userId);
  const { chat, row, status, timeline, goToMessage, selection, setDialog, handlers, starredIds } = conversation;
  const { rows } = useGroupChatRows();
  const { isSelecting, selected, stop: stopSelecting } = selection;
  /** null while not searching. */
  const [searchText, setSearchText] = useState<string | null>(null);
  const isSearching = searchText !== null;

  useEffect(() => () => {
    sharedPostPresentationService.deactivateAllPlayers();
    voiceNotePlaybackService.stop();
  }, []);

  useEffect(() => {
    if (!isSearching) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { setSearchText(null); return true; });
    return () => subscription.remove();
  }, [isSearching]);

  useEffect(() => {
    if (!isSelecting) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { stopSelecting(); return true; });
    return () => subscription.remove();
  }, [isSelecting, stopSelecting]);

  // A link to one message goes there once, when the chat has loaded.
  const openingKey = `${openMessageId}:${openedAt}`;
  const openedMessageRef = useRef('');
  const isLoaded = status === 'ready' && !timeline.loading;
  useEffect(() => {
    if (!isLoaded || !openMessageId || openedMessageRef.current === openingKey) return;
    openedMessageRef.current = openingKey;
    void goToMessage(openMessageId);
  }, [goToMessage, isLoaded, openMessageId, openingKey]);

  const handleBack = (): void => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/Chat');
  };
  const handleOpenResult = useCallback((messageId: string): void => {
    setSearchText(null);
    void goToMessage(messageId);
  }, [goToMessage]);

  const handleCopy = (): void => {
    Clipboard.setString(textToCopy(selected, describeGroupMessage));
    toast.success(selected.length === 1 ? 'Message copied' : 'Messages copied');
    stopSelecting();
  };
  const handleStarSelected = (): void => { handlers.toggleStar(selected); stopSelecting(); };

  const communityId = chat?.communityId || row?.communityId || '';
  const isGone = status === 'missing' || (status === 'error' && !chat);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.surface }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />
      {isSelecting ? <MessageSelectionHeader count={selected.length} onClose={stopSelecting} /> : isSearching
        ? <ConversationSearchHeader text={searchText} onChangeText={setSearchText} onClose={() => setSearchText(null)} />
        : <ConversationHeader chat={chat} row={row} typingText={conversation.typingText} onBack={handleBack} onOpenInfo={() => router.push(groupChatInfoRoute(chatId))} onOpenSearch={() => setSearchText('')} onSwitchGroup={siblingGroups(rows, communityId).length > 1 ? () => setDialog({ kind: 'groups' }) : undefined} onCall={chat && conversation.canSend && !chat.ongoingCall ? () => setDialog({ kind: 'call' }) : undefined} />}
      {isGone ? (
        <View style={[styles.center, { backgroundColor: colors.canvas }]}>
          {status === 'missing' ? (
            <ProjectEmptyState
              icon={<MessageCircle size={28} color={colors.mutedText} />}
              title="You are not in this group"
              hint="It was deleted, or you left or were removed."
              actionLabel={communityId ? 'See the Community\'s groups' : 'Go back'}
              onAction={() => (communityId ? router.replace(communityChatsRoute(communityId)) : handleBack())}
            />
          ) : <ProjectEmptyState icon={<WifiOff size={28} color={colors.mutedText} />} title={conversation.errorMessage ?? 'Could not load this group.'} actionLabel="Try again" onAction={onRetry} />}
        </View>
      ) : (
        <KeyboardAvoidingView behavior="padding" style={styles.fill}>
          {chat?.ongoingCall ? <OngoingCallBar chatId={chatId} name={chat.name} call={chat.ongoingCall} /> : null}
          <View style={[styles.fill, { backgroundColor: colors.canvas }]}>
            {/* It stays under the search, so closing search is back at the same place. */}
            <View style={styles.fill} accessibilityElementsHidden={isSearching} importantForAccessibility={isSearching ? 'no-hide-descendants' : 'auto'}>
              {chat && conversation.isAdmin && canHaveJoinRequests(chat) ? <JoinRequestsBar chatId={chatId} chatName={chat.name} /> : null}
              <PinnedMessagesBar messages={conversation.pinnedMessages} onOpen={(messageId) => void goToMessage(messageId)} />
              <ConversationMessages chatId={chatId} userId={userId} conversation={conversation} />
            </View>
            {isSearching ? (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas }]}>
                <ConversationSearch chatId={chatId} userId={userId} text={searchText} loadedMessages={timeline.messages} starredIds={conversation.starredIds} people={conversation.people} onOpen={handleOpenResult} />
              </View>
            ) : null}
          </View>
          {/* Hidden, not unmounted, while searching: a file waiting to be sent stays. */}
          {chat && row ? (
            <View style={isSearching || isSelecting ? styles.hidden : undefined}>
              <ConversationComposer
                chatId={chatId}
                userId={userId}
                chatName={chat.name}
                members={conversation.mentionable}
                people={conversation.people}
                sender={conversation.sender}
                canSend={conversation.canSend}
                isAnnouncements={chat.kind === 'announcements'}
                canMentionAll={conversation.canMentionAll}
                notifyTyping={conversation.notifyTyping}
                stopTyping={conversation.stopTyping}
                replyTo={conversation.replyTo}
                onClearReply={conversation.clearReply}
                editing={conversation.editing}
                onClearEdit={conversation.clearEdit}
                onSaveEdit={conversation.saveEdit}
                onNewPoll={() => conversation.setDialog({ kind: 'poll' })}
                onNewTask={() => conversation.setDialog({ kind: 'task', message: null })}
                onNewEvent={() => setDialog({ kind: 'event', message: null })}
                onShareLocation={() => setDialog({ kind: 'location' })}
                onShareContact={() => setDialog({ kind: 'contact' })}
              />
            </View>
          ) : null}
          {isSelecting ? (
            <MessageSelectionBar
              count={selected.length}
              canForward={selected.every(canForwardMessage)}
              isEverythingStarred={selected.length > 0 && selected.every((message) => starredIds.has(message.id))}
              onForward={() => { setDialog({ kind: 'forward', messages: selected }); stopSelecting(); }}
              onToggleStar={handleStarSelected}
              onCopy={handleCopy}
              onDelete={() => setDialog({ kind: 'delete', messages: selected })}
            />
          ) : null}
        </KeyboardAvoidingView>
      )}
      {openCallId && chat && !isGone ? <JoinCallPrompt key={`${openCallId}:${openedAt}`} chatId={chatId} name={chat.name} call={chat.ongoingCall ?? null} /> : null}
      <ConversationDialogs chatId={chatId} userId={userId} conversation={conversation} />
    </SafeAreaView>
  );
}

/** The timeline, or what to show while there is none. */
function ConversationMessages({ chatId, userId, conversation }: { chatId: string; userId: string; conversation: Conversation }) {
  const { colors } = useAppTheme();
  const { chat, row, timeline, items, canSend, isLive } = conversation;
  const { loadOlder, loadNewer, reload } = timeline;
  const handleLoadOlder = useCallback(() => void loadOlder(), [loadOlder]);
  const handleLoadNewer = useCallback(() => void loadNewer(), [loadNewer]);
  const handleReload = useCallback(() => void reload(), [reload]);

  if (timeline.messages.length > 0) {
    return (
      <ConversationTimeline
        key={timeline.windowKey}
        handleRef={conversation.timelineRef}
        items={items}
        targetId={timeline.windowTargetId}
        isLive={isLive}
        hasOlder={timeline.hasOlder}
        loadingOlder={timeline.loadingOlder}
        loadingNewer={timeline.loadingNewer}
        newWhileDetached={timeline.newWhileDetached}
        chatId={chatId}
        viewerId={userId}
        people={conversation.people}
        rights={conversation.rights}
        handlers={conversation.handlers}
        readUntil={conversation.readUntil}
        highlightedId={conversation.highlightedId}
        starredIds={conversation.starredIds}
        pinnedIds={conversation.pinnedIds}
        onLoadOlder={handleLoadOlder}
        onLoadNewer={handleLoadNewer}
        onReturnToLatest={handleReload}
        selectedIds={conversation.selection.isSelecting ? conversation.selection.selectedIds : null}
        mentionIds={conversation.mentionIds}
        onMessagesSeen={conversation.markMentionsSeen}
      />
    );
  }
  if (timeline.loading || !chat || !row) return <ChatConversationSkeleton />;
  // The chat has a newer message than this person's last "Clear chat", so an empty list means it could not be loaded.
  const isUnloaded = chat.lastMessage !== null && chat.lastActivityAt > row.clearedAt;
  if (timeline.errorMessage || isUnloaded) {
    return (
      <View style={styles.center}>
        <ProjectEmptyState icon={<WifiOff size={28} color={colors.mutedText} />} title={timeline.errorMessage ?? 'The messages are not on this phone yet'} hint={timeline.errorMessage ? undefined : 'They appear when you are back online.'} actionLabel="Try again" onAction={handleReload} />
      </View>
    );
  }
  return (
    <View style={styles.center}>
      <MessageCircle size={28} color={colors.mutedText} />
      <Text accessibilityRole="header" style={[styles.emptyTitle, { color: colors.text }]}>No messages yet</Text>
      {canSend ? <Text style={{ color: colors.mutedText, fontSize: 14 }}>Send the first one.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
});
