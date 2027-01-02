import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, KeyboardAvoidingView, Pressable, StatusBar, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { Ban, CircleAlert, EllipsisVertical, Flag, MessageCircle, Trash2, User } from 'lucide-react-native';
import { toast } from 'sonner-native';
import ChatComposer from '@/components/chat/ChatComposer';
import ChatPhotoViewer from '@/components/chat/ChatPhotoViewer';
import { ChatConversationSkeleton } from '@/components/chat/ChatSkeletons';
import ChatVideoViewer from '@/components/chat/ChatVideoViewer';
import { DocumentPreviewModal } from '@/components/chat/DocumentPreviewModal';
import ChatListNotice from '@/components/chat/group/list/ChatListNotice';
import MessageActionsModal, { type ChatMessageAction } from '@/components/chat/MessageActionsModal';
import MessageBubble from '@/components/chat/MessageBubble';
import ReportPostModal from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/ReportPostModal';
import CustomModal from '@/components/ui/CustomModal';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useBusinessChat } from '@/lib/hooks/useBusinessChat';
import { useBusinessPeer } from '@/lib/hooks/useBusinessPeer';
import { useChatAttachment } from '@/lib/hooks/useChatAttachment';
import { useChatSender, type ChatSendTarget } from '@/lib/hooks/useChatSender';
import { useDirectDraft } from '@/lib/hooks/useDirectDraft';
import { useUnsentBusinessMessages } from '@/lib/hooks/useUnsentBusinessMessages';
import { businessChatId, businessPeerName, takeBusinessChatStart } from '@/lib/messaging/businessChats';
import { describeChatBusy, notifyBusy } from '@/lib/messaging/chatBusy';
import { ChatDraft } from '@/lib/messaging/ChatDraft';
import { getMsgId } from '@/lib/messaging/chatMessageHelpers';
import { toChatPhoto, type ChatPhoto } from '@/lib/messaging/chatPhoto';
import { ChatUploadCancelledError, type Attachment, type FullMessage, type OutgoingContent } from '@/lib/messaging/MessagingService';
import { saveChatFile } from '@/lib/messaging/saveChatFile';
import { businessChatService } from '@/lib/services/BusinessChatService';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { unsentBusinessMessageService, type BusinessOutgoing } from '@/lib/services/UnsentBusinessMessageService';
import { voiceNotePlaybackService } from '@/lib/services/VoiceNotePlaybackService';
import type { Sticker } from '@/lib/types/sticker';
import { withCleanup } from '@/lib/utils/withCleanup';
import BusinessChatHeader from './BusinessChatHeader';
import BusinessProductBar from './BusinessProductBar';
import { useBusinessChatBlock } from './useBusinessChatBlock';

type BusinessConversationViewProps = { userId: string; peerId: string; savedChatId: string };
type BusinessDialog = 'menu' | 'block' | 'clear' | 'report';

/** Replies can't be quoted in these chats, so there is nothing to go to. */
const ignoreReply = (): void => undefined;
const reasonOf = (error: unknown): string => (error instanceof Error && error.message ? error.message : 'Message not sent. Tap it to try again.');

/** A buyer and a seller talking about a listing, the same chat as on the website. */
export default function BusinessConversationView({ userId, peerId, savedChatId }: BusinessConversationViewProps) {
  const { isDark, colors } = useAppTheme();
  const router = useRouter();
  // "Message seller" hands over the listing; otherwise the chat itself says which one it is about.
  const [start] = useState(() => takeBusinessChatStart(peerId));
  const [chatId, setChatId] = useState(savedChatId);
  const conversation = useBusinessChat(chatId, userId);
  const { chat, addMessage, removeMessage } = conversation;
  // Messages that were not sent wait on this phone, also after the chat is closed.
  const sharedChatId = businessChatId(userId, peerId);
  const { messages, outbox } = useUnsentBusinessMessages(sharedChatId, userId, conversation);
  const product = start?.product ?? chat?.product ?? null;
  const peer = useBusinessPeer(peerId, chat?.peer ?? null);
  const name = peer ? businessPeerName(peer) : start?.sellerName || businessPeerName(null);
  const block = useBusinessChatBlock(userId, peerId, name);
  const isBlocked = block.isBlockedByMe || block.isBlockedByOther;

  const [draft] = useState(() => new ChatDraft());
  useDirectDraft(draft, userId, `business_${peerId}`);
  const attachment = useChatAttachment(useCallback((title: string, message: string) => { toast.error(title, { description: message }); }, []));
  const [isSending, setIsSending] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [dialog, setDialog] = useState<BusinessDialog | null>(null);
  const [photo, setPhoto] = useState<ChatPhoto | null>(null);
  const [video, setVideo] = useState<Attachment | null>(null);
  const [file, setFile] = useState<Attachment | null>(null);

  const target = useMemo((): ChatSendTarget<FullMessage, BusinessOutgoing> => ({
    senderId: userId,
    createPending: (content) => businessChatService.createPending(peerId, userId, content),
    renew: (message) => ({ ...message, id: getMsgId(message), localState: 'pending' }),
    save: async (pending, content) => {
      const about = content.product ?? product;
      if (!about) throw new Error('Open this chat from a listing to send a message.');
      const saved = await businessChatService.send(pending, content, about);
      // Messages are always saved in the chat both members share, also when an older one was open.
      setChatId(sharedChatId);
      return saved;
    },
  }), [peerId, product, sharedChatId, userId]);
  const { uploadProgress, voiceNoteUpload, send, needsUpload, retry, cancelUpload, discard } = useChatSender({ target, addMessage, removeMessage, outbox });
  const busyMessage = describeChatBusy({ uploadProgress, voiceNoteUpload, isPreparing: attachment.isPreparing, isSending });

  // On screen: this chat is in front and the app is open. Messages that arrive behind a locked phone stay unread.
  const isFocused = useIsFocused();
  const [isForeground, setIsForeground] = useState(AppState.currentState === 'active');
  const isOnScreen = isFocused && isForeground;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setIsForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  // Its own messages are not announced while it is on screen.
  useEffect(() => {
    if (!isOnScreen) return;
    businessChatService.setOpenPeer(peerId);
    // Another chat may be on screen already: only this one's own mark goes.
    return () => { if (businessChatService.isOpen(peerId)) businessChatService.setOpenPeer(''); };
  }, [isOnScreen, peerId]);
  useFocusEffect(useCallback(() => () => voiceNotePlaybackService.stop(), []));

  const unreadCount = chat?.unreadCount ?? 0;
  useEffect(() => {
    if (!isOnScreen || unreadCount === 0) return;
    businessChatService.markRead(chatId).catch((error: unknown) => {
      console.warn('[BusinessConversationView.markRead] Error:', error instanceof Error ? error.message : 'Unknown error');
    });
  }, [chatId, isOnScreen, unreadCount]);

  const handleSend = async (): Promise<void> => {
    const { pending } = attachment;
    const text = draft.get().trim();
    if (busyMessage) { notifyBusy(busyMessage); return; }
    if ((!text && !pending) || !product || isBlocked) return;
    draft.set('');
    if (pending) setIsSending(true);
    try {
      await send({ text, product }, pending ? {
        localFile: { kind: 'attachment', uri: pending.uri, fileName: pending.fileName, mimeType: pending.mimeType },
        preview: { text, attachment: { url: pending.uri, fileName: pending.fileName, fileType: pending.mimeType, fileSize: pending.sizeBytes } },
      } : {});
      if (pending) attachment.clear(pending.uri);
      void interactionFeedbackService.play('success');
    } catch (error: unknown) {
      if (error instanceof ChatUploadCancelledError) {
        // The file and the words go back, ready to send again.
        draft.set((current) => (current.trim() ? current : text));
        toast('Upload cancelled');
        return;
      }
      if (pending) attachment.clear(pending.uri);
      console.error('[BusinessConversationView.handleSend] Error:', error instanceof Error ? error.message : 'Unknown error');
      toast.error(reasonOf(error));
    } finally {
      if (pending) setIsSending(false);
    }
  };

  const sendNow = async (content: OutgoingContent, options?: Parameters<typeof send>[1]): Promise<void> => {
    if (busyMessage) { notifyBusy(busyMessage); return; }
    if (!product || isBlocked) return;
    try {
      await send({ ...content, product }, options);
      void interactionFeedbackService.play('success');
    } catch (error: unknown) {
      if (error instanceof ChatUploadCancelledError) return;
      console.error('[BusinessConversationView.sendNow] Error:', error instanceof Error ? error.message : 'Unknown error');
      toast.error(reasonOf(error));
    }
  };
  const handleSticker = (sticker: Sticker): void => void sendNow({ text: '', stickerData: { type: 'sticker', stickerId: sticker.id, stickerUrl: sticker.imageUrl, packId: sticker.packId, stickerWidth: sticker.width, stickerHeight: sticker.height } });
  const handleVoiceNote = (uri: string, durationSeconds: number): void => void sendNow({ text: '' }, {
    localFile: { kind: 'voiceNote', uri, durationSeconds },
    preview: { text: '', voiceNoteData: { type: 'voiceNote', audioUrl: uri, audioDuration: Math.max(1, Math.round(durationSeconds)) } },
  });

  const handleRetry = useCallback((message: FullMessage): void => {
    const messageId = getMsgId(message);
    if (needsUpload(messageId) && busyMessage) { notifyBusy(busyMessage); return; }
    retry(message, messageId)?.then(() => void interactionFeedbackService.play('success'), (error: unknown) => {
      console.error('[BusinessConversationView.handleRetry] Error:', error instanceof Error ? error.message : 'Unknown error');
      toast.error(reasonOf(error));
    });
  }, [busyMessage, needsUpload, retry]);
  const handleDiscard = useCallback((message: FullMessage) => discard(getMsgId(message)), [discard]);
  const handlePhoto = useCallback((url: string) => setPhoto(toChatPhoto(url)), []);

  const handleClear = async (): Promise<void> => {
    setIsClearing(true);
    await withCleanup(businessChatService.clear(chatId, messages).then(() => {
      // Messages that were never sent are only on this phone.
      messages.filter((message) => message.localState === 'failed').forEach(handleDiscard);
      void unsentBusinessMessageService.dropFailed(userId, sharedChatId);
      setDialog(null);
      toast.success('Chat deleted');
    }, (error: unknown) => {
      console.error('[BusinessConversationView.handleClear] Error:', error instanceof Error ? error.message : 'Unknown error');
      setDialog(null);
      toast.error('This chat could not be deleted. Please try again.');
    }), () => setIsClearing(false));
  };

  const openProfile = (): void => { if (peer?.userName) router.push({ pathname: '/profile/[username]', params: { username: peer.userName } }); };
  const menu: ChatMessageAction[] = [
    ...(peer?.userName ? [{ icon: User, label: 'View profile', onPress: openProfile }] : []),
    { icon: Flag, label: 'Report', onPress: () => setDialog('report') },
    { icon: Ban, label: block.isBlockedByMe ? 'Unblock' : 'Block', onPress: () => (block.isBlockedByMe ? void block.setBlocked(false) : setDialog('block')) },
    ...(messages.length > 0 ? [{ icon: Trash2, label: 'Delete chat', onPress: () => setDialog('clear') }] : []),
  ];
  const newestFirst = useMemo(() => [...messages].reverse(), [messages]);

  let body = <ChatConversationSkeleton />;
  if (messages.length > 0) {
    body = (
      <FlatList
        data={newestFirst}
        inverted
        keyExtractor={getMsgId}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: 12 }}
        keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 80 }}
        // Inverted: the end is the top, where the older messages are.
        onEndReached={conversation.loadOlder}
        onEndReachedThreshold={0.5}
        ListFooterComponent={conversation.isLoadingOlder ? <ActivityIndicator accessibilityLabel="Loading older messages" color={colors.accent} style={{ marginVertical: 10 }} /> : null}
        renderItem={({ item, index }) => (
          <MessageBubble
            msg={item}
            currentUserId={userId}
            senderName={name}
            showAvatar={index === 0 || newestFirst[index - 1].senderId !== item.senderId}
            replyPreview={null}
            onPressReply={ignoreReply}
            isRead={item.status === 'read'}
            isHighlighted={false}
            animateEntry={index === 0}
            isStarred={false}
            onImagePress={handlePhoto}
            onPreviewDoc={setFile}
            onOpenVideo={setVideo}
            onRetry={handleRetry}
            onDiscard={handleDiscard}
          />
        )}
      />
    );
  } else if (conversation.hasError) {
    body = <ChatListNotice Icon={CircleAlert} isError title="Messages are unavailable" message="Check your connection and try again." actionLabel="Try again" onAction={conversation.reload} />;
  } else if (!conversation.isLoading) {
    body = <ChatListNotice Icon={MessageCircle} title="No messages yet" message={product ? `Ask ${name} about ${product.productTitle}.` : 'Open a listing in the market and tap Message seller.'} />;
  }

  let disabledReason: string | null = null;
  if (block.isBlockedByMe) disabledReason = `You blocked ${name}.`;
  else if (block.isBlockedByOther) disabledReason = 'You cannot message this person.';
  else if (!product && !conversation.isLoading) disabledReason = conversation.hasError ? 'You can write here once the messages load.' : 'Open a listing in the market to message its seller.';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />
      <BusinessChatHeader>
        <Pressable accessibilityRole="button" accessibilityLabel={`${name}, view profile`} disabled={!peer?.userName} onPress={openProfile} style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <UserAvatar userId={peerId} firstName={name} size={38} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{name}</Text>
            {peer?.userName ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12 }}>@{peer.userName}</Text> : null}
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Chat options" onPress={() => setDialog('menu')} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <EllipsisVertical size={20} color={colors.icon} />
        </Pressable>
      </BusinessChatHeader>
      {product ? <BusinessProductBar product={product} /> : null}

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: colors.canvas }}>{body}</View>
        <ChatComposer
          draft={draft}
          placeholder="Message"
          disabledReason={disabledReason}
          disabledTone="neutral"
          disabledAction={block.isBlockedByMe ? { label: 'Unblock', busyLabel: 'Unblocking…', isBusy: block.isBusy, onPress: () => void block.setBlocked(false) } : undefined}
          attachment={attachment}
          uploadProgress={uploadProgress}
          voiceNoteUpload={voiceNoteUpload}
          onCancelUpload={cancelUpload}
          isSending={isSending}
          replyTo={null}
          onCancelReply={ignoreReply}
          editingText={null}
          onCancelEdit={ignoreReply}
          onChangeText={draft.set}
          onSend={() => void handleSend()}
          onSendVoiceNote={handleVoiceNote}
          onStickerSelect={handleSticker}
        />
      </KeyboardAvoidingView>

      <MessageActionsModal visible={dialog === 'menu'} actions={menu} onClose={() => setDialog(null)} />
      <CustomModal
        visible={dialog === 'block'} type="danger" title={`Block ${name}?`} message="They will no longer be able to message or call you."
        confirmText="Block" cancelText="Cancel" isLoading={block.isBusy}
        onConfirm={() => void block.setBlocked(true).then(() => setDialog(null))} onClose={() => setDialog(null)}
      />
      <CustomModal
        visible={dialog === 'clear'} type="danger" title="Delete chat?" message={`The messages go from your view only. ${name} keeps their copy.`}
        confirmText="Delete" cancelText="Cancel" isLoading={isClearing}
        onConfirm={() => void handleClear()} onClose={() => setDialog(null)}
      />
      {dialog === 'report' ? (
        <ReportPostModal visible onClose={() => setDialog(null)} target={{ contentType: 'user', targetId: peerId, reportedUserId: peerId, routePath: peer?.userName ? `/profile/viewOtherProfile/${peer.userName}` : '/messages', previewText: name, label: 'Profile' }} />
      ) : null}
      <DocumentPreviewModal visible={file !== null} attachment={file} onClose={() => setFile(null)} />
      <ChatVideoViewer url={video?.url ?? null} title={video?.fileName} onClose={() => setVideo(null)} onSave={() => { if (video) void saveChatFile(video); }} />
      {photo ? <ChatPhotoViewer photo={photo} onClose={() => setPhoto(null)} /> : null}
    </SafeAreaView>
  );
}
