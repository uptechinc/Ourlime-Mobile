import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { withCleanup } from '@/lib/utils/withCleanup';
// React's own JSX factory: NativeWind's Babel plugin rewrites JSX and createElement, but not direct calls to this.
import { jsx as createNativeElement } from 'react/jsx-runtime';
import {
    View,
    Text,
    TouchableOpacity,
    KeyboardAvoidingView,
    Platform,
    StatusBar,
    Image,
    ActivityIndicator,
    Pressable,
    FlatList,
    ScrollView,
    Clipboard,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
    type ScrollViewProps,
} from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import { toast } from 'sonner-native';
import ReportPostModal from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/ReportPostModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Icon from 'react-native-vector-icons/Feather';
import { Forward, Pin, Reply, Star, Trash2 } from 'lucide-react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthService, type UserProfile } from '@/lib/services/AuthService';
import { messagingService, ChatUploadCancelledError, type FullMessage, type Attachment, type OutgoingContent, type VoiceNoteData } from '@/lib/messaging/MessagingService';
import { describeMessageForReply, replyPreviewText } from '@/lib/messaging/replyPreview';
import ChatVideoViewer from '@/components/chat/ChatVideoViewer';
import { voiceNotePlaybackService } from '@/lib/services/VoiceNotePlaybackService';
import { RelationshipService } from '@/lib/services/RelationshipService';
import { StickerService } from '@/lib/sticker/StickerService';
import { ChatSettingsMenu } from '@/components/chat/ChatSettingsMenu';
import { ChatMediaPanel } from '@/components/chat/ChatMediaPanel';
import ForwardSheet from '@/components/chat/group/conversation/ForwardSheet';
import { toForwardable } from '@/lib/messaging/forwardableMessage';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { DocumentPreviewModal } from '@/components/chat/DocumentPreviewModal';
import { ChatDraft, isSameChatProfile } from '@/lib/messaging/ChatDraft';
import ChatComposer from '@/components/chat/ChatComposer';
import type { ChatAttachOption } from '@/components/chat/ChatAttachSheet';
import type { ChatMessageAction } from '@/components/chat/MessageActionsModal';
import { DeleteMessageModal } from '@/components/chat/DeleteMessageModal';
import CallMessage from '@/components/chat/friendChat/CallMessage';
import DirectPinnedBar from '@/components/chat/friendChat/DirectPinnedBar';
import DirectSearchSheet from '@/components/chat/friendChat/DirectSearchSheet';
import SelectableRow from '@/components/chat/friendChat/SelectableRow';
import AlbumContent from '@/components/chat/group/conversation/AlbumContent';
import AlbumPreviewSheet from '@/components/chat/group/conversation/AlbumPreviewSheet';
import AlbumViewer, { type AlbumPhotoAction } from '@/components/chat/group/conversation/AlbumViewer';
import ChatPhotoViewer from '@/components/chat/ChatPhotoViewer';
import { useStarredDirectMessages } from '@/lib/hooks/useStarredDirectMessages';
import { toChatPhoto, type ChatPhoto } from '@/lib/messaging/chatPhoto';
import { saveChatFile } from '@/lib/messaging/saveChatFile';
import MessageSelectionBar, { MessageSelectionHeader } from '@/components/chat/group/conversation/MessageSelectionBar';
import PeopleSectionsSheet from '@/components/chat/group/conversation/PeopleSectionsSheet';
import PinDurationSheet from '@/components/chat/group/conversation/PinDurationSheet';
import ShareContactSheet from '@/components/chat/group/conversation/ShareContactSheet';
import ShareLocationSheet from '@/components/chat/group/conversation/ShareLocationSheet';
import { ContactContent, LocationContent } from '@/components/chat/group/conversation/SharedCardContent';
import { NewMessagesLine } from '@/components/chat/group/conversation/TimelineLines';
import { useGroupMediaPicker } from '@/components/chat/group/conversation/useGroupMediaPicker';
import { useDirectDraft } from '@/lib/hooks/useDirectDraft';
import { useDirectPins } from '@/lib/hooks/useDirectPins';
import { canSelectMessage, useDirectSelection } from '@/lib/hooks/useDirectSelection';
import { useUnreadLine } from '@/lib/hooks/useUnreadLine';
import { contactText, DIRECT_CHAT_LIMITS, findAlbums, locationText, readQuotedGroup, type DirectContact, type DirectLocation, type QuotedGroup } from '@/lib/messaging/directMessages';
import { placeNameText } from '@/lib/messaging/placeName';
import { takePrivateReply } from '@/lib/messaging/privateReply';
import { groupChatMessageRoute } from '@/lib/navigation/groupChatRoutes';
import { directChatService } from '@/lib/services/DirectChatService';
import { serverClockService } from '@/lib/services/ServerClockService';
import { Timestamp } from 'firebase/firestore';
import MessageBubble from '@/components/chat/MessageBubble';
import { useChatAttachment } from '@/lib/hooks/useChatAttachment';
import { useChatSender, type ChatSendTarget } from '@/lib/hooks/useChatSender';
import { stopAlbum } from '@/lib/messaging/albumQueue';
import { describeChatBusy, notifyBusy, UPLOAD_KEPT_TEXT } from '@/lib/messaging/chatBusy';
import { findReplyTarget, getMsgId, readReplySeconds } from '@/lib/messaging/chatMessageHelpers';
import UserAvatar from '@/components/ui/UserAvatar';
import CustomModal, { type CustomModalType } from '@/components/ui/CustomModal';
import type { ReplyReference } from '@/lib/types/message';
import type { GroupMessage } from '@/lib/types/groupChat';
import type { Sticker } from '@/lib/types/sticker';
import { useSimpleChatMessages } from '@/lib/hooks/useSimpleChatMessages';
import { useUnsentDirectMessages } from '@/lib/hooks/useUnsentDirectMessages';
import { useMessagingEligibilityNotice, isPermissionRefusal } from '@/lib/hooks/useMessagingEligibilityNotice';
import { messagingEligibilityService } from '@/lib/services/MessagingEligibilityService';
import { useTypingIndicator } from '@/lib/hooks/useTypingIndicator';
import { useActivityStatuses } from '@/lib/hooks/useActivityStatuses';
import TypingIndicator from '@/components/chat/TypingIndicator';
import { useResourceStore } from '@/lib/store/useResourceStore';
import { ChatConversationSkeleton, ChatHeaderIdentitySkeleton } from '@/components/chat/ChatSkeletons';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { presenceService, ACTIVITY_STATUS_COLORS, ACTIVITY_STATUS_LABELS, type PresenceState } from '@/lib/services/PresenceService';
import { useCallCoordinator } from '@/lib/contexts/CallContext';
import { useCallStore } from '@/lib/store/useCallStore';
import { useCallElsewhereNotice } from '@/lib/hooks/useCallElsewhereNotice';
import { simpleChatMessageService } from '@/lib/services/SimpleChatMessageService';
import { conversationResourceService, isPlaceholderPeer } from '@/lib/services/ConversationResourceService';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { sharedPostPresentationService } from '@/lib/services/SharedPostPresentationService';
import { SHEET_COLUMN } from '@/lib/helpers/responsiveLayout';
import { afterModalClose } from '@/lib/utils/afterModalClose';

const authService = AuthService.getInstance();
const relationshipService = RelationshipService.getInstance();
const stickerService = StickerService.getInstance();

type QuotedMessage = FullMessage & { group?: QuotedGroup };
type ChatSheet = { kind: 'search' | 'location' | 'contact' } | { kind: 'pin' | 'reactions'; message: FullMessage } | { kind: 'album'; album: FullMessage[]; index: number };

// How far from the newest message the reader must scroll before "jump to latest" appears.
const JUMP_TO_LATEST_DISTANCE = 600;

/**
 * The message list's scroll view, created outside NativeWind: its wrapper drops the `ref` of React Native
 * 0.86's function-component ScrollView, which left the list unable to scroll programmatically (jumping to a reply
 * or to the latest message silently did nothing).
 */
function renderMessageScrollView(props: ScrollViewProps): ReactElement<ScrollViewProps> {
    return createNativeElement(ScrollView, props) as ReactElement<ScrollViewProps>;
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function ChatPage() {
    const { id: friendId } = useLocalSearchParams<{ id: string }>();
    const router = useRouter();
    const { isDark, colors } = useAppTheme();
    const { activeUserId } = useAppData();
    const currentUserId = activeUserId ?? '';
    const chatRoomId = messagingService.getChatRoomId(currentUserId, friendId ?? '');
    // The conversation list makes a new copy of this friend whenever its last-message preview changes; the same
    // profile is kept unless something the chat shows changed, so the message bubbles don't all redraw.
    const cachedFriendRef = useRef<UserProfile | null>(null);
    const cachedFriend = useResourceStore((state) => {
        const next = state.conversations.data?.find((conversation) => conversation.uid === friendId) ?? null;
        const previous = cachedFriendRef.current;
        if (previous && next && isSameChatProfile(previous, next)) return previous;
        cachedFriendRef.current = next;
        return next;
    });

    const [friend, setFriend] = useState<UserProfile | null>(cachedFriend);
    // True until the friend's profile lookup settles, so the header shows a placeholder instead of a blank gap.
    const [friendLookupPending, setFriendLookupPending] = useState(!cachedFriend);
    const [friendPresence, setFriendPresence] = useState<PresenceState | null>(null);
    const {
        messages: loadedMessages,
        loading: isLoading,
        errorMessage: messageError,
        reload: reloadMessages,
        mode: timelineMode,
        windowKey,
        windowTargetId,
        hasOlder,
        hasNewer,
        loadingOlder,
        loadingNewer,
        newWhileDetached,
        loadOlder,
        loadNewer,
        jumpToMessage,
        refreshMessage,
        addMessage,
        removeMessage,
        clearMessages,
        newestLoadedTime,
        loadedIds,
    } = useSimpleChatMessages(friendId ?? '', chatRoomId);
    const { messages: allMessages, outbox } = useUnsentDirectMessages({ chatId: chatRoomId, userId: currentUserId, loaded: loadedMessages, isLive: timelineMode === 'live', hasOlder });
    const messages = useMemo(
        () => allMessages.filter((message) => !(message.deletedFor ?? []).includes(currentUserId)),
        [allMessages, currentUserId],
    );
    const listRef = useRef<FlatList<FullMessage>>(null);
    // Photos and videos sent together are one row, under the first one's id.
    const albums = useMemo(() => findAlbums(messages), [messages]);
    const rowIdOf = useMemo(() => new Map([...albums].flatMap(([rowId, album]) => album.map((item) => [getMsgId(item), rowId] as const))), [albums]);
    const rows = useMemo(() => messages.filter((message) => (rowIdOf.get(getMsgId(message)) ?? getMsgId(message)) === getMsgId(message)), [messages, rowIdOf]);
    // Newest first for the inverted list, so the newest message sits at the bottom.
    const listMessages = useMemo(() => [...rows].reverse(), [rows]);
    const pinnedMessages = useDirectPins(chatRoomId, currentUserId, messages);
    const selection = useDirectSelection(messages);
    const unreadLine = useUnreadLine(messages, friendId ?? '', currentUserId, timelineMode === 'live');
    const [sheet, setSheet] = useState<ChatSheet | null>(null);
    const [isDeletingSelected, setIsDeletingSelected] = useState(false);
    const [highlightedId, setHighlightedId] = useState<string | null>(null);
    const [isAwayFromLatest, setIsAwayFromLatest] = useState(false);
    // After a jump loads a new window, the jumped-to message is centered once its rows are laid out.
    const [pendingCenter, setPendingCenter] = useState<{ windowKey: number; id: string | null }>({ windowKey: 0, id: null });
    if (pendingCenter.windowKey !== windowKey) {
        setPendingCenter({ windowKey, id: windowTargetId });
        setIsAwayFromLatest(false);
    }
    // What's being typed; kept out of this screen's state so a keystroke doesn't redraw the screen (lib/messaging/ChatDraft.ts).
    const [draft] = useState(() => new ChatDraft());
    const { beginEdit, endEdit } = useDirectDraft(draft, currentUserId, friendId ?? '');
    const { isPeerTyping, notifyTyping, stopTyping } = useTypingIndicator(chatRoomId, friendId ?? '');
    // Live online / busy / away / working / offline, as they picked it, while they're using Ourlime.
    const friendIdList = useMemo(() => (friendId ? [friendId] : []), [friendId]);
    const friendStatuses = useActivityStatuses(friendIdList);
    const friendStatus = friendId ? friendStatuses[friendId] ?? friendPresence?.status ?? 'offline' : 'offline';
    const [replyTo, setReplyTo] = useState<QuotedMessage | null>(null);
    const [isSending, setIsSending] = useState(false);
    // Website parity: starred messages, editing your own messages, reporting a message.
    const [starredMessageIds, setStarredMessageIds] = useState<Set<string>>(new Set());
    const [editingMessage, setEditingMessage] = useState<FullMessage | null>(null);
    const [reportMessage, setReportMessage] = useState<FullMessage | null>(null);
    const [showStarred, setShowStarred] = useState(false);
    const starredList = useStarredDirectMessages({ viewerId: currentUserId, chatId: chatRoomId, messages, starredIds: starredMessageIds, isOpen: showStarred });
    const [showSettings, setShowSettings] = useState(false);
    const [lightboxPhoto, setLightboxPhoto] = useState<ChatPhoto | null>(null);
    const [videoViewer, setVideoViewer] = useState<Attachment | null>(null);
    const [wallpaperUri, setWallpaperUri] = useState<string | null>(null);
    const [randomStickerBg, setRandomStickerBg] = useState<string | null>(null);
    const [blockState, setBlockState] = useState({ isBlockedByMe: false, isBlockedByOther: false });
    const isBlocked = blockState.isBlockedByMe || blockState.isBlockedByOther;
    const [isUnblocking, setIsUnblocking] = useState(false);
    const [photoToDelete, setPhotoToDelete] = useState<FullMessage | null>(null);
    const [showMediaPanel, setShowMediaPanel] = useState(false);
    const [forwardedMessages, setForwardedMessages] = useState<GroupMessage[]>([]);
    const [previewDocAttachment, setPreviewDocAttachment] = useState<Attachment | null>(null);
    const [chatModal, setChatModal] = useState<{
        visible: boolean;
        type: CustomModalType;
        title: string;
        message: string;
        confirmText?: string;
        cancelText?: string;
        onConfirm?: () => void;
    }>({
        visible: false,
        type: 'info',
        title: '',
        message: '',
    });
    // Explain up front when this member can't be messaged, whichever way the chat was opened.
    useMessagingEligibilityNotice(friendId, (message) => setChatModal({
        visible: true,
        type: 'info',
        title: "Can't message yet",
        message,
        confirmText: 'Go back',
        cancelText: 'Stay',
        onConfirm: () => router.back(),
    }));

    // "Reply privately" in a group: this chat opens with that message quoted.
    useFocusEffect(useCallback(() => {
        const quote = friendId ? takePrivateReply(friendId) : null;
        if (!quote) return;
        setReplyTo({ id: quote.messageId, message: quote.text, senderId: quote.userId, receiverId: currentUserId, status: 'sent', timestamp: Timestamp.fromMillis(quote.timestamp), group: quote.group });
    }, [currentUserId, friendId]));

    const handledCallMessageRef = useRef<string | null>(null);
    const messageListContentStyle = useMemo(() => ({ paddingVertical: 12 }), []);

    const wallpaperKey = `ourlime_chat_wallpaper_${currentUserId}_${friendId}`;

    useEffect(() => {
        return () => {
            sharedPostPresentationService.deactivateAllPlayers();
            voiceNotePlaybackService.stop();
            if (friendId && currentUserId) {
                void simpleChatMessageService.markRead(friendId);
                void conversationResourceService.patchConversation(currentUserId, friendId, { unreadCount: 0 });
            }
        };
    }, [friendId, currentUserId]);

    useEffect(() => {
        if (currentUserId && friendId) messagingService.prepareToSend(currentUserId, friendId);
    }, [currentUserId, friendId]);

    useEffect(() => {
        if (!friendId) return;
        const refreshPresence = () => void presenceService.getPresence(friendId).then(setFriendPresence).catch(() => setFriendPresence(null));
        refreshPresence();
        const timer = setInterval(refreshPresence, 60_000);
        return () => clearInterval(timer);
    }, [friendId]);

    // Mark messages as read immediately on open and whenever new messages arrive
    useEffect(() => {
        if (!friendId || !currentUserId) return;
        void simpleChatMessageService.markRead(friendId);
        void conversationResourceService.patchConversation(currentUserId, friendId, { unreadCount: 0 });
    }, [friendId, currentUserId, messages.length]);

    useEffect(() => {
        const latest = timelineMode === 'live' ? messages.at(-1) : undefined;
        if (!latest || latest.senderId !== friendId) return;
        const messageId = getMsgId(latest);
        if (latest.message === '[SYS:CALL_ENDED]') return;
        if (handledCallMessageRef.current === messageId) return;
        if (latest.message !== '[SYS:VIDEO_CALL_INVITE]' && latest.message !== '[SYS:VOICE_CALL_INVITE]') return;
        if (Date.now() - latest.timestamp.toMillis() > 45_000) return;
        handledCallMessageRef.current = messageId;
        // Legacy call records remain visible, but current call signaling is handled globally.
    }, [friendId, messages, timelineMode]);

    // Load wallpaper or random sticker background on entry
    useEffect(() => {
        if (!wallpaperKey) return;
        AsyncStorage.getItem(wallpaperKey).then((val) => {
            if (val) {
                setWallpaperUri(val);
            } else {
                const unsub = stickerService.subscribeToAllStickers((stickers) => {
                    if (stickers.length > 0) {
                        const idx = Math.floor(Math.random() * stickers.length);
                        setRandomStickerBg(stickers[idx].imageUrl);
                    }
                });
                return () => unsub();
            }
        }).catch(() => {});
    }, [wallpaperKey]);

    const handleUploadWallpaper = async (uri: string) => {
        setWallpaperUri(uri);
        await AsyncStorage.setItem(wallpaperKey, uri).catch(() => {});
        setChatModal({
            visible: true,
            type: 'success',
            title: 'Wallpaper Updated',
            message: 'Chat background updated successfully.',
            confirmText: 'OK',
        });
    };

    const handleResetWallpaper = async () => {
        setWallpaperUri(null);
        await AsyncStorage.removeItem(wallpaperKey).catch(() => {});
        setChatModal({
            visible: true,
            type: 'success',
            title: 'Wallpaper Reset',
            message: 'Chat background reset to default.',
            confirmText: 'OK',
        });
    };

    // Check block status
    useEffect(() => {
        if (!friendId || !currentUserId) return;
        let isCurrent = true;
        relationshipService.checkBlockStatus(currentUserId, friendId)
            .then((status) => { if (isCurrent) setBlockState(status); })
            .catch((error: unknown) => console.warn('[ChatScreen.checkBlockStatus] Error:', error instanceof Error ? error.message : 'unavailable'));
        return () => { isCurrent = false; };
    }, [friendId, currentUserId]);

    const handleUnblock = async (): Promise<void> => {
        if (!friendId || !currentUserId || isUnblocking) return;
        setIsUnblocking(true);
        try {
            await relationshipService.unblockUserFirestore(currentUserId, friendId);
            setBlockState((current) => ({ ...current, isBlockedByMe: false }));
            toast.success(`${friend?.firstName ?? 'This person'} is unblocked`);
            // They may have blocked this person too.
            setBlockState(await relationshipService.checkBlockStatus(currentUserId, friendId));
        } catch (error: unknown) {
            console.error('[ChatScreen.handleUnblock] Error:', error);
            toast.error('Could not unblock. Please try again.');
        } finally {
            setIsUnblocking(false);
        }
    };

    const getCallActiveForMessage = useCallback((index: number): boolean => {
        for (let newerIndex = index + 1; newerIndex < rows.length; newerIndex += 1) {
            if (rows[newerIndex].message === '[SYS:CALL_ENDED]') return false;
        }
        // In a jumped-to window the newer messages aren't loaded, so an old invite can't be shown as joinable.
        return timelineMode === 'live';
    }, [rows, timelineMode]);

    // Load friend profile
    useEffect(() => {
        if (!friendId) return;
        // A chat-list entry without a saved name ("User @user") still loads the real profile.
        if (cachedFriend && !isPlaceholderPeer(cachedFriend)) {
            setFriend((current) => (current && isSameChatProfile(current, cachedFriend) ? current : cachedFriend));
            setFriendLookupPending(false);
            return;
        }
        setFriendLookupPending(true);
        // withCleanup, not .finally(): the runtime Promise can lack finally (lib/utils/withCleanup.ts).
        void withCleanup(authService.getUserProfileIfAvailable(friendId).then((profile) => {
            if (profile) setFriend((current) => (current && isSameChatProfile(current, profile) ? current : profile));
        }).catch((error: unknown) => {
            console.error('[ChatPage.loadFriend] Error:', error);
        }), () => {
            setFriendLookupPending(false);
        });
    }, [cachedFriend, friendId]);

    const handleMessageTextChange = useCallback((text: string) => {
        draft.set(text);
        if (!editingMessage) notifyTyping(text);
    }, [draft, editingMessage, notifyTyping]);

    useEffect(() => draft.subscribe(() => {
        if (!draft.get().trim()) stopTyping();
    }), [draft, stopTyping]);

    const handleAttachmentRejected = useCallback((title: string, message: string) => {
        setChatModal({ visible: true, type: 'warning', title, message, confirmText: 'OK' });
    }, []);
    const attachment = useChatAttachment(handleAttachmentRejected);
    const { pending: pendingAttachment, clear: clearAttachment } = attachment;
    const media = useGroupMediaPicker(attachment, DIRECT_CHAT_LIMITS.albumItems);

    /** How this chat saves a message: the copy on screen and the saved one share an id, so it can't be saved twice. */
    const sendTarget = useMemo((): ChatSendTarget<FullMessage, OutgoingContent> => {
        const receiverId = friendId ?? '';
        const createPending = (content: OutgoingContent) => messagingService.createPendingMessage(receiverId, currentUserId, content);
        return {
            senderId: currentUserId,
            createPending,
            renew: (message, content) => {
                // The database takes a message time within an hour of now; an older failed message goes as sent now.
                const isTooOld = Date.now() - message.timestamp.toMillis() > 50 * 60 * 1000;
                return { ...message, id: getMsgId(message), timestamp: isTooOld ? createPending(content).timestamp : message.timestamp, localState: 'pending' };
            },
            save: (pending, content) => messagingService.sendMessage(
                receiverId, content.text, currentUserId, content.replyTo, content.attachment, content.stickerData, content.voiceNoteData, undefined,
                {
                    messageId: pending.id,
                    timestampMillis: pending.timestamp.toMillis(),
                    ...(content.albumId ? { albumId: content.albumId } : {}),
                    ...(content.location ? { location: content.location } : {}),
                    ...(content.contact ? { contact: content.contact } : {}),
                },
            ),
        };
    }, [currentUserId, friendId]);
    const { uploadProgress, voiceNoteUpload, send: sendMessage, needsUpload, retry: retrySend, cancelUpload, discard } = useChatSender({ target: sendTarget, addMessage, removeMessage, outbox });
    const busyMessage = describeChatBusy({ uploadProgress, voiceNoteUpload, isPreparing: attachment.isPreparing, isSending });

    /** "Not sent. Tap to retry": the same message (same id, so it can't be saved twice) goes again. */
    const handleRetrySend = useCallback((message: FullMessage) => {
        const messageId = getMsgId(message);
        if (needsUpload(messageId) && busyMessage) { notifyBusy(busyMessage); return; }
        void retrySend(message, messageId)?.then(() => {
            void interactionFeedbackService.play('success');
        }, async (error: unknown) => {
            console.error('[ChatScreen.handleRetrySend] Error:', error);
            toast.error(await messagingEligibilityService.refusalReason(error, friendId ?? '') ?? 'Still not sent. Check your connection and tap to try again.');
        });
    }, [busyMessage, friendId, needsUpload, retrySend]);

    const { hide: hideUnreadLine } = unreadLine;
    /** The quote saved with the next message; the banner above the message box closes. */
    const takeReply = useCallback((): ReplyReference | undefined => {
        hideUnreadLine();
        if (!replyTo) return undefined;
        setReplyTo(null);
        return {
            messageId: getMsgId(replyTo),
            originalMessage: describeMessageForReply(replyTo),
            originalSenderId: replyTo.senderId,
            originalTimestamp: replyTo.timestamp,
            ...replyTo.group,
        };
    }, [hideUnreadLine, replyTo]);

    const showLastMessage = useCallback((message: FullMessage, lastMessage: string) => {
        if (!friendId) return;
        void conversationResourceService.patchConversation(currentUserId, friendId, { lastMessage, lastMessageTime: message.timestamp, lastMessageSenderId: currentUserId, unreadCount: 0 });
    }, [currentUserId, friendId]);

    /** A place or somebody's profile: a text message with a card. */
    const handleSendCard = useCallback(async (card: { location: DirectLocation } | { contact: DirectContact } | { placeName: string }) => {
        if (!friendId || !currentUserId || isBlocked) return;
        const content: OutgoingContent = 'placeName' in card
            ? { text: placeNameText(card.placeName), replyTo: takeReply() }
            : { text: 'location' in card ? locationText(card.location) : contactText(card.contact), replyTo: takeReply(), ...card };
        try {
            const saved = await sendMessage(content);
            showLastMessage(saved, describeMessageForReply(saved));
            void interactionFeedbackService.play('success');
        } catch (error: unknown) {
            console.error('[ChatScreen.handleSendCard] Error:', error);
            toast.error(await messagingEligibilityService.refusalReason(error, friendId) ?? 'Message not sent. Tap it to try again.');
        }
    }, [currentUserId, friendId, isBlocked, sendMessage, showLastMessage, takeReply]);

    /** Photos and videos as one album: all on screen at once, then uploaded and saved one after the other. */
    const handleSendAlbum = useCallback(async (caption: string) => {
        if (busyMessage) { notifyBusy(busyMessage); return; }
        if (!friendId || !currentUserId || isBlocked) return;
        const files = media.album;
        const replyRef = takeReply();
        media.clearAlbum();
        // The box holds a sent message while that is being edited.
        if (!editingMessage) draft.set('');
        setIsSending(true);
        // One photo left after the others were taken out is an ordinary message.
        const albumId = files.length > 1 ? messagingService.createPendingMessage(friendId, currentUserId, { text: '' }).id : undefined;
        const start = serverClockService.nowSync();
        const waiting = files.map((file, index) => {
            const content: OutgoingContent = { text: index === 0 ? caption : '', ...(index === 0 && replyRef ? { replyTo: replyRef } : {}), ...(albumId ? { albumId } : {}) };
            const preview = { ...content, attachment: { url: file.uri, fileName: file.fileName, fileType: file.mimeType, fileSize: file.sizeBytes } };
            // A millisecond apart, so they stay in the order they were chosen.
            const pending = { ...messagingService.createPendingMessage(friendId, currentUserId, preview), timestamp: Timestamp.fromMillis(start + index) };
            return { content, pending, localFile: { kind: 'attachment' as const, uri: file.uri, fileName: file.fileName, mimeType: file.mimeType } };
        });
        waiting.forEach(({ pending, content, localFile }) => {
            outbox.keep(pending, content, localFile);
            addMessage(pending);
        });
        let failure: unknown = null;
        for (const [index, { content, pending, localFile }] of waiting.entries()) {
            try {
                const saved = await sendMessage(content, { localFile, pending });
                showLastMessage(saved, localFile.fileName);
            } catch (error: unknown) {
                failure = error;
                if (!(error instanceof ChatUploadCancelledError)) continue;
                stopAlbum(waiting.slice(index + 1), error.isKept, outbox, discard);
                break;
            }
        }
        setIsSending(false);
        if (!failure) void interactionFeedbackService.play('success');
        else if (failure instanceof ChatUploadCancelledError) toast(failure.isKept ? UPLOAD_KEPT_TEXT : 'Upload cancelled');
        else {
            console.error('[ChatScreen.handleSendAlbum] Error:', failure);
            toast.error(await messagingEligibilityService.refusalReason(failure, friendId) ?? 'Some photos were not sent. Tap them to try again.');
        }
    }, [addMessage, busyMessage, currentUserId, discard, draft, editingMessage, friendId, isBlocked, media, outbox, sendMessage, showLastMessage, takeReply]);

    // Send message
    const handleSend = useCallback(async () => {
        if (busyMessage) { notifyBusy(busyMessage); return; }
        const messageText = draft.get();
        if ((!messageText.trim() && !pendingAttachment) || !friendId || !currentUserId || isSending || isBlocked) return;
        if (editingMessage) {
            const target = editingMessage;
            const nextText = messageText.trim();
            if (!nextText || nextText === target.message) { setEditingMessage(null); endEdit(); return; }
            setIsSending(true);
            setEditingMessage(null);
            endEdit();
            try {
                await messagingService.editMessage(friendId, currentUserId, target.timestamp.seconds, nextText, target.id);
                await refreshMessage(target);
                toast.success('Message edited');
            } catch (error: unknown) {
                console.error('[ChatScreen.editMessage] Error:', error);
                beginEdit(nextText);
                setEditingMessage(target);
                toast.error(error instanceof Error ? error.message : 'Messages can only be edited within 20 minutes');
            } finally {
                setIsSending(false);
            }
            return;
        }
        const text = messageText.trim();
        draft.set('');
        // Only an attachment upload blocks the composer; a message itself shows at once and saves in the background.
        if (pendingAttachment) setIsSending(true);

        const replyRef = takeReply();

        // A photo, video or file shows at once from the phone (with the sending clock) while it uploads.
        const localFile = pendingAttachment
            ? { kind: 'attachment' as const, uri: pendingAttachment.uri, fileName: pendingAttachment.fileName, mimeType: pendingAttachment.mimeType }
            : undefined;
        const localAttachment: Attachment | undefined = pendingAttachment
            ? { url: pendingAttachment.uri, fileName: pendingAttachment.fileName, fileType: pendingAttachment.mimeType, fileSize: pendingAttachment.sizeBytes }
            : undefined;
        const content: OutgoingContent = { text, replyTo: replyRef };

        let keepAttachment = false;
        try {
            const serverMessage = await sendMessage(content, { localFile, preview: { ...content, attachment: localAttachment } });
            void conversationResourceService.patchConversation(currentUserId, friendId, {
                lastMessage: text || (serverMessage.attachment ? serverMessage.attachment.fileName : 'Attachment'),
                lastMessageTime: serverMessage.timestamp,
                lastMessageSenderId: currentUserId,
                unreadCount: 0,
            });
            void interactionFeedbackService.play('success');
        } catch (err) {
            if (err instanceof ChatUploadCancelledError) {
                if (err.isKept) { toast(UPLOAD_KEPT_TEXT); return; }
                // Cancelled from the composer: the file and text go back, ready to send again.
                keepAttachment = true;
                draft.set((current) => current.trim() ? current : text);
                toast('Upload cancelled');
                return;
            }
            console.error('[ChatScreen.handleSend] Error:', err);
            // A rules refusal gets the plain reason; anything else stays on the bubble as "Not sent. Tap to retry".
            if (isPermissionRefusal(err) && friendId) {
                void messagingEligibilityService.check(friendId).then((result) => {
                    setChatModal(result.allowed
                        ? { visible: true, type: 'error', title: 'Send Failed', message: 'Your message could not be sent. Tap it to try again.', confirmText: 'OK' }
                        : { visible: true, type: 'info', title: "Can't send yet", message: result.message, confirmText: 'OK' });
                });
            } else {
                toast.error('Message not sent. Tap it to try again.');
            }
        } finally {
            if (pendingAttachment) {
                // A failed upload stays on its bubble for retry; a cancelled one goes back to the composer.
                if (!keepAttachment) clearAttachment(pendingAttachment.uri);
                setIsSending(false);
            }
        }
    }, [busyMessage, draft, friendId, currentUserId, isSending, takeReply, pendingAttachment, isBlocked, editingMessage, beginEdit, endEdit, refreshMessage, sendMessage, clearAttachment]);

    // Start a call
    const callCoordinator = useCallCoordinator();
    // Same account already calling / on a call with this friend from another device: show a pill and block calling.
    const thisDeviceCallId = useCallStore((state) => state.session?.id ?? null);
    const callElsewhereNotice = useCallElsewhereNotice(currentUserId, friendId, friend?.firstName || friend?.userName || 'them', thisDeviceCallId);
    const isCallingBlocked = isBlocked || callElsewhereNotice !== null;
    const handleStartCall = useCallback(async (type: 'audio' | 'video') => {
        if (!friendId || !currentUserId || isBlocked) return;
        const displayName = `${friend?.firstName ?? ''} ${friend?.lastName ?? ''}`.trim() || friend?.userName || 'Ourlime member';
        await callCoordinator.startCall(
            { userId: friendId, displayName, userName: friend?.userName ?? '', ...(friend?.profilePicture ? { profilePicture: friend.profilePicture } : {}) },
            type === 'audio' ? 'voice' : 'video',
        );
    }, [callCoordinator, friend, friendId, currentUserId, isBlocked]);

    /** Uploads a recorded voice note (voiceNotes/{uid}/…m4a) and sends it like the website does. */
    const handleSendVoiceNote = useCallback(async (uri: string, durationSeconds: number) => {
        if (voiceNoteUpload !== null) { notifyBusy('Your previous voice note is still sending…'); return; }
        if (!friendId || !currentUserId || isBlocked) return;
        // Shows at once, playable from the phone, with the sending clock while it uploads.
        const localVoiceNote: VoiceNoteData = { type: 'voiceNote', audioUrl: uri, audioDuration: Math.max(1, Math.round(durationSeconds)) };
        const content: OutgoingContent = { text: '', replyTo: takeReply() };
        try {
            const serverMessage = await sendMessage(content, { localFile: { kind: 'voiceNote', uri, durationSeconds }, preview: { ...content, voiceNoteData: localVoiceNote } });
            void conversationResourceService.patchConversation(currentUserId, friendId, {
                lastMessage: 'Voice note',
                lastMessageTime: serverMessage.timestamp,
                lastMessageSenderId: currentUserId,
                unreadCount: 0,
            });
            void interactionFeedbackService.play('success');
        } catch (error: unknown) {
            console.error('[ChatScreen.handleSendVoiceNote] Error:', error);
            toast.error(await messagingEligibilityService.refusalReason(error, friendId) ?? 'Voice note not sent. Tap it to try again.');
        }
    }, [currentUserId, friendId, isBlocked, sendMessage, takeReply, voiceNoteUpload]);

    const handleStickerSelect = useCallback(async (sticker: Sticker) => {
        if (busyMessage) { notifyBusy(busyMessage); return; }
        if (!friendId || !currentUserId || isBlocked) return;
        const stickerData = {
            type: 'sticker' as const,
            stickerId: sticker.id,
            stickerUrl: sticker.imageUrl,
            packId: sticker.packId,
            stickerWidth: sticker.width,
            stickerHeight: sticker.height,
        };
        try {
            const serverMessage = await sendMessage({ text: '', stickerData, replyTo: takeReply() });
            void conversationResourceService.patchConversation(currentUserId, friendId, {
                lastMessage: '🎨 Sticker',
                lastMessageTime: serverMessage.timestamp,
                lastMessageSenderId: currentUserId,
                unreadCount: 0,
            });
            void interactionFeedbackService.play('success');
        } catch (error: unknown) {
            console.error('[ChatScreen.handleStickerSelect] Error:', error);
            toast.error(await messagingEligibilityService.refusalReason(error, friendId) ?? 'Sticker not sent. Tap it to try again.');
        }
    }, [busyMessage, friendId, currentUserId, isBlocked, sendMessage, takeReply]);

    /** One after the other: each delete rewrites the chat's last message. */
    const deleteMessages = useCallback(async (deleted: readonly FullMessage[], deleteForEveryone: boolean) => {
        if (!friendId || !currentUserId) return;
        let failure: unknown = null;
        let failedCount = 0;
        for (const message of deleted) {
            // A photo of the album that never went is only on this phone: the server has nothing to delete.
            if (message.localState === 'failed') { discard(getMsgId(message)); continue; }
            try {
                await messagingService.deleteMessage(friendId, currentUserId, message.timestamp.seconds, deleteForEveryone, message.id);
                await refreshMessage(message);
                if (deleteForEveryone && pinnedMessages.some((pinned) => pinned.id === message.id)) await directChatService.setPinned(chatRoomId, currentUserId, getMsgId(message), false);
            } catch (error: unknown) {
                console.error('[ChatScreen.deleteMessages] Error:', error);
                failure = error;
                failedCount += 1;
            }
        }
        if (!failure) toast.success(deleteForEveryone ? 'Deleted for everyone' : 'Deleted for you');
        else if (deleted.length === 1) toast.error(failure instanceof Error ? failure.message : 'The message could not be deleted.');
        else toast.error(`${failedCount} of ${deleted.length} messages could not be deleted.`);
    }, [chatRoomId, currentUserId, discard, friendId, pinnedMessages, refreshMessage]);

    const handleForward = useCallback((chosen: readonly FullMessage[]): void => setForwardedMessages(chosen.map((message) => toForwardable(message, getMsgId(message)))), []);


    const togglePin = useCallback(async (message: FullMessage, isPinned: boolean, durationMs = 0) => {
        try {
            await directChatService.setPinned(chatRoomId, currentUserId, getMsgId(message), isPinned, durationMs);
            toast.success(isPinned ? 'Pinned for both of you' : 'Unpinned');
        } catch (error: unknown) {
            console.error('[ChatScreen.togglePin] Error:', error);
            toast.error(isPinned ? 'The message could not be pinned.' : 'The message could not be unpinned.');
        }
    }, [chatRoomId, currentUserId]);

    const handleReact = useCallback(async (msg: FullMessage, emoji: string) => {
        if (!currentUserId || isBlocked) return;
        try {
            await messagingService.toggleReaction(chatRoomId, msg.timestamp.seconds, emoji, currentUserId, msg.id);
            await refreshMessage(msg);
        } catch (error: unknown) {
            console.error('[ChatScreen.handleReact] Error:', error);
            toast.error('The reaction could not be saved.');
        }
    }, [chatRoomId, currentUserId, isBlocked, refreshMessage]);

    useEffect(() => {
        if (!currentUserId || !friendId) return;
        messagingService.getStarredMessageIds(currentUserId, friendId)
            .then(setStarredMessageIds)
            .catch((error: unknown) => console.warn('[ChatScreen.loadStarred] Error:', error instanceof Error ? error.message : 'unavailable'));
    }, [currentUserId, friendId]);

    /** Stars all of them, or takes the star off when all have one. */
    const toggleStars = useCallback((targets: readonly FullMessage[]) => {
        if (!currentUserId || !friendId || targets.length === 0) return;
        const wasStarred = targets.every((message) => starredMessageIds.has(getMsgId(message)));
        const changed = targets.map(getMsgId).filter((id) => starredMessageIds.has(id) === wasStarred);
        const mark = (isStarred: boolean): void => setStarredMessageIds((current) => {
            const next = new Set(current);
            changed.forEach((id) => { if (isStarred) next.add(id); else next.delete(id); });
            return next;
        });
        mark(!wasStarred);
        Promise.all(changed.map((id) => messagingService.setMessageStarred(currentUserId, friendId, id, !wasStarred)))
            .then(() => toast.success(`${targets.length === 1 ? 'Message' : 'Messages'} ${wasStarred ? 'unstarred' : 'starred'}`))
            .catch((error: unknown) => {
                console.error('[ChatScreen.toggleStars] Error:', error);
                mark(wasStarred);
                toast.error('Could not update starred messages');
            });
    }, [currentUserId, friendId, starredMessageIds]);

    const handleCopySelected = (): void => {
        const { selected } = selection;
        Clipboard.setString(selected.length === 1 ? selected[0].message || describeMessageForReply(selected[0]) : selected.map((message) => (
            `[${new Date(message.timestamp.toMillis()).toLocaleString()}] ${message.senderId === currentUserId ? 'You' : friend?.firstName ?? 'Friend'}: ${message.message || describeMessageForReply(message)}`
        )).join('\n'));
        toast.success('Copied');
        selection.stop();
    };

    const handleEditRequest = useCallback((msg: FullMessage) => {
        setReplyTo(null);
        setEditingMessage(msg);
        beginEdit(msg.message);
    }, [beginEdit]);

    const handleDeleteChat = useCallback(async () => {
        if (!chatRoomId) return;
        try {
            const result = await messagingService.clearChatHistory(chatRoomId, newestLoadedTime(), loadedIds());
            clearMessages(result.clearedAt);
            await conversationResourceService.finishRemoval(currentUserId, friendId, result);
        } catch (error: unknown) {
            console.error('[ChatScreen.handleDeleteChat] Error:', error);
            toast.error('Could not delete the chat. Please try again.');
            await conversationResourceService.finishRemoval(currentUserId, friendId, null).catch(() => undefined);
        }
    }, [chatRoomId, clearMessages, currentUserId, friendId, loadedIds, newestLoadedTime]);

    useEffect(() => {
        if (!highlightedId) return;
        const timer = setTimeout(() => setHighlightedId(null), 2500);
        return () => clearTimeout(timer);
    }, [highlightedId]);

    // `index` is the message's position oldest-first; the inverted list counts from the newest.
    const scrollToLoadedMessage = useCallback((index: number) => {
        const rowId = rowIdOf.get(getMsgId(messages[index])) ?? getMsgId(messages[index]);
        const rowIndex = listMessages.findIndex((message) => getMsgId(message) === rowId);
        if (rowIndex < 0) return;
        setHighlightedId(rowId);
        listRef.current?.scrollToIndex({ index: rowIndex, animated: true, viewPosition: 0.5 });
    }, [listMessages, messages, rowIdOf]);

    // WhatsApp-style: tapping a reply's quote goes to the original. If it isn't loaded, only the messages around
    // it are loaded (not everything in between); scrolling then pages older/newer from there.
    const handleJumpToReply = useCallback(async (reply: ReplyReference) => {
        const quotedGroup = readQuotedGroup(reply);
        if (quotedGroup) {
            router.push(groupChatMessageRoute(quotedGroup.chatId, reply.messageId));
            return;
        }
        const loadedIndex = findReplyTarget(messages, reply);
        if (loadedIndex >= 0) {
            scrollToLoadedMessage(loadedIndex);
            return;
        }
        try {
            const targetId = await jumpToMessage({
                messageId: reply.messageId,
                timestampSeconds: readReplySeconds(reply.originalTimestamp),
                senderId: reply.originalSenderId,
            });
            if (!targetId) {
                toast('The original message is no longer available');
                return;
            }
            setHighlightedId(targetId);
        } catch (error: unknown) {
            console.error('[ChatScreen.handleJumpToReply] Error:', error);
            toast.error('The original message could not be loaded.');
        }
    }, [jumpToMessage, messages, router, scrollToLoadedMessage]);

    // The bubbles get a callback that never changes, so a new message doesn't redraw every bubble in the list.
    const jumpToReplyRef = useRef(handleJumpToReply);
    useEffect(() => {
        jumpToReplyRef.current = handleJumpToReply;
    }, [handleJumpToReply]);
    const handlePressReply = useCallback((reply: ReplyReference) => jumpToReplyRef.current(reply), []);

    /** A search result, a pinned or a starred message. */
    const handleOpenMessage = useCallback((message: FullMessage) => {
        handlePressReply({ messageId: getMsgId(message), originalMessage: '', originalSenderId: message.senderId, originalTimestamp: message.timestamp });
    }, [handlePressReply]);

    const handleJumpToStarred = useCallback((message: FullMessage) => {
        setShowStarred(false);
        handleOpenMessage(message);
    }, [handleOpenMessage]);

    const handleJumpToLatest = useCallback(() => {
        setIsAwayFromLatest(false);
        if (timelineMode === 'detached') {
            void reloadMessages();
            return;
        }
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
    }, [reloadMessages, timelineMode]);

    // Fired once the rows of a freshly loaded window are laid out (all of them render on the first pass).
    const handleListContentSizeChange = useCallback(() => {
        if (!pendingCenter.id) return;
        const rowId = rowIdOf.get(pendingCenter.id) ?? pendingCenter.id;
        const index = listMessages.findIndex((message) => getMsgId(message) === rowId);
        setPendingCenter((current) => ({ ...current, id: null }));
        if (index >= 0) listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 });
    }, [listMessages, pendingCenter.id, rowIdOf]);

    // A loaded message far off-screen hasn't been laid out yet: load the window around it instead of guessing.
    const handleScrollToIndexFailed = useCallback(({ index }: { index: number }) => {
        const target = listMessages[index];
        if (!target) return;
        void jumpToMessage({ messageId: getMsgId(target), timestampSeconds: target.timestamp.seconds, senderId: target.senderId })
            .then((targetId) => { if (targetId) setHighlightedId(targetId); })
            .catch((error: unknown) => console.error('[ChatScreen.handleScrollToIndexFailed] Error:', error));
    }, [jumpToMessage, listMessages]);

    // Inverted list: offset 0 is the newest message.
    const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
        const away = event.nativeEvent.contentOffset.y > JUMP_TO_LATEST_DISTANCE;
        setIsAwayFromLatest((current) => (current === away ? current : away));
    }, []);

    const handleReachedOldest = useCallback(() => {
        void loadOlder();
    }, [loadOlder]);

    const handleReachedNewest = useCallback(() => {
        void loadNewer();
    }, [loadNewer]);

    const showJumpToLatest = timelineMode === 'detached' || isAwayFromLatest;

    // Lets reply boxes show what they replied to when the stored quote is empty (voice notes, files, stickers).
    const messagesById = useMemo(() => new Map(messages.map((message) => [getMsgId(message), message])), [messages]);

    /** What can be done with one photo of an album. */
    const albumActionsOf = (messageId: string): AlbumPhotoAction[] => {
        const photo = messagesById.get(messageId);
        if (!photo || photo.localState) return [];
        return [
            ...(isBlocked ? [] : [{ key: 'reply', label: 'Reply', Icon: Reply, onPress: () => setReplyTo(photo) }]),
            { key: 'star', label: starredMessageIds.has(messageId) ? 'Unstar' : 'Star', Icon: Star, onPress: () => toggleStars([photo]) },
            { key: 'forward', label: 'Forward', Icon: Forward, onPress: () => handleForward([photo]) },
            { key: 'delete', label: 'Delete', Icon: Trash2, isDanger: true, onPress: () => setPhotoToDelete(photo) },
        ];
    };

    const renderMessage = useCallback(({ item: message, index }: { item: FullMessage; index: number }) => {
        const isCallEnded = message.message === '[SYS:CALL_ENDED]';
        const isCallInvite = message.message === '[SYS:VIDEO_CALL_INVITE]' || message.message === '[SYS:VOICE_CALL_INVITE]';

        const messageId = getMsgId(message);
        const album = albums.get(messageId);
        const line = unreadLine.messageId !== null && (rowIdOf.get(unreadLine.messageId) ?? unreadLine.messageId) === messageId ? <NewMessagesLine /> : null;

        if (isCallEnded || isCallInvite) {
            return (
                <>
                {line}
                <CallMessage
                    msg={message}
                    currentUserId={currentUserId}
                    friendFirstName={friend?.firstName ?? 'Friend'}
                    onJoinCall={handleStartCall}
                    callActive={isCallInvite ? getCallActiveForMessage(rows.length - 1 - index) : false}
                />
                </>
            );
        }

        if (!friend) return null;
        const group = album ?? [message];
        const quotedGroup = readQuotedGroup(message.replyTo);
        const isPinned = pinnedMessages.some((pinned) => getMsgId(pinned) === messageId);
        // The album draws the photos and their captions itself.
        const shown: FullMessage = album ? { ...message, attachment: undefined, message: '', localState: album.some((item) => item.localState === 'pending') ? 'pending' : message.localState } : message;
        const bubble = (
            <MessageBubble
                msg={shown}
                currentUserId={currentUserId}
                senderName={friend.firstName ?? 'U'}
                senderImage={friend.profilePicture}
                replyAuthorName={`${message.replyTo?.originalSenderId === currentUserId ? 'You' : quotedGroup?.senderName || friend.firstName}${quotedGroup ? ` · ${quotedGroup.name || 'Group'}` : ''}`}
                isRead={message.status === 'read'}
                onReply={isBlocked ? undefined : () => setReplyTo(message)}
                onDelete={(_msg, forEveryone) => void deleteMessages(group, forEveryone)}
                onReact={(_msg, emoji) => void handleReact(message, emoji)}
                onShowReactions={() => setSheet({ kind: 'reactions', message })}
                onForward={() => handleForward(group)}
                extraActions={(): ChatMessageAction[] => [
                    { icon: 'check-circle', label: 'Select', onPress: () => selection.start(group) },
                    ...(isBlocked && !isPinned ? [] : [{ icon: Pin, label: isPinned ? 'Unpin' : 'Pin', onPress: () => (isPinned ? void togglePin(message, false) : setSheet({ kind: 'pin', message })) }]),
                ]}
                renderContent={album || message.location || message.contact ? (_msg, isOwn, onLongPress) => {
                    if (album) return <AlbumContent album={album.map((item) => ({ id: getMsgId(item), message: item.message, attachment: item.attachment }))} isOwn={isOwn} onLongPress={onLongPress} onOpen={(position) => setSheet({ kind: 'album', album, index: position })} />;
                    if (message.location) return <LocationContent location={message.location} isOwn={isOwn} onLongPress={onLongPress} />;
                    return message.contact ? <ContactContent contact={message.contact} isOwn={isOwn} onLongPress={onLongPress} /> : null;
                } : undefined}
                onImagePress={(url) => setLightboxPhoto(toChatPhoto(url, message.attachment?.url === url ? message.attachment : undefined))}
                onPreviewDoc={setPreviewDocAttachment}
                onOpenVideo={setVideoViewer}
                replyPreview={message.replyTo ? replyPreviewText(message.replyTo.originalMessage, messagesById.get(message.replyTo.messageId)) : null}
                onPressReply={handlePressReply}
                isHighlighted={highlightedId !== null && (rowIdOf.get(highlightedId) ?? highlightedId) === messageId}
                animateEntry={timelineMode === 'live' && index === 0}
                isStarred={starredMessageIds.has(getMsgId(message))}
                onToggleStar={() => toggleStars(group)}
                onEdit={album ? undefined : handleEditRequest}
                onReport={setReportMessage}
                onRetry={handleRetrySend}
                onDiscard={() => group.filter((item) => item.localState === 'failed').forEach((item) => discard(getMsgId(item)))}
            />
        );
        return (
            <>
                {line}
                {selection.isSelecting ? (
                    <SelectableRow
                        label={`${message.senderId === currentUserId ? 'You' : friend.firstName ?? 'Friend'}: ${album ? `Album, ${album.length} photos and videos` : describeMessageForReply(message)}`}
                        isSelected={selection.selectedIds.has(messageId)}
                        isDisabled={!canSelectMessage(message)}
                        onToggle={() => selection.toggle(group)}
                    >
                        {bubble}
                    </SelectableRow>
                ) : bubble}
                {/* Photos of an album that were not sent, each with its own second try. */}
                {album && !message.localState ? album.filter((item) => item.localState === 'failed').map((item) => (
                    <TouchableOpacity key={getMsgId(item)} accessibilityRole="button" onPress={() => handleRetrySend(item)} style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-end', paddingHorizontal: 16 }}>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.destructiveText }}>{`${item.attachment?.fileName ?? 'Photo'} not sent. Tap to retry`}</Text>
                    </TouchableOpacity>
                )) : null}
            </>
        );
    }, [albums, colors.destructiveText, currentUserId, deleteMessages, discard, friend, getCallActiveForMessage, handlePressReply, handleReact, handleForward, handleStartCall, highlightedId, isBlocked, messagesById, pinnedMessages, rowIdOf, rows.length, selection, starredMessageIds, togglePin, toggleStars, unreadLine.messageId, handleEditRequest, handleRetrySend, timelineMode]);

    const attachOptions: ChatAttachOption[] = [
        { key: 'camera', icon: 'camera', label: 'Camera', description: 'Take a photo now', color: '#0e7490', background: '#cffafe', onPress: () => void media.takePhoto() },
        { key: 'media', icon: 'image', label: 'Photos and videos', description: `Up to ${DIRECT_CHAT_LIMITS.albumItems} at once`, accessibilityLabel: 'Attach photo or video', color: '#047857', background: '#dcfce7', onPress: () => void media.pickMedia() },
        { key: 'document', icon: 'file-text', label: 'Document', description: 'Share a PDF, Word or other file', accessibilityLabel: 'Attach document', color: '#1d4ed8', background: '#eff6ff', onPress: () => void attachment.pickDocument() },
        { key: 'audio', icon: 'music', label: 'Audio', description: 'Share a sound file', color: '#be123c', background: '#ffe4e6', onPress: () => void media.pickAudio() },
        { key: 'contact', icon: 'user', label: 'Contact', description: 'Share somebody\'s Ourlime profile', color: '#475569', background: '#e2e8f0', onPress: () => setSheet({ kind: 'contact' }) },
        { key: 'location', icon: 'map-pin', label: 'Location', description: 'Where you are now, or a place', color: '#15803d', background: '#dcfce7', onPress: () => setSheet({ kind: 'location' }) },
    ];

    const activeBg = wallpaperUri ?? randomStickerBg;

    return (
        <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
            <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />

            {/* ── Header ────────────────────────────────────────────────── */}
            {selection.isSelecting ? <MessageSelectionHeader count={selection.selected.length} onClose={selection.stop} /> : (
            <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 8,
                paddingVertical: 10,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
                backgroundColor: colors.surface,
            }}>
                <TouchableOpacity
                    onPress={() => router.back()}
                    accessibilityRole="button"
                    accessibilityLabel="Back to friends"
                    hitSlop={{ top: 12, right: 12, bottom: 12, left: 12 }}
                    style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: 6 }}
                >
                    <Icon name="chevron-left" size={30} color={colors.text} />
                </TouchableOpacity>

                {friend ? (
                    <TouchableOpacity
                        style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 4 }}
                        onPress={() => router.push({ pathname: '/profile/[username]', params: { username: friend.userName } })}
                    >
                        <UserAvatar userId={friend.uid} profileImage={friend.profilePicture} firstName={friend.firstName ?? 'U'} size={38} />
                        <View style={{ marginLeft: 10, flex: 1 }}>
                            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                                {friend.firstName} {friend.lastName}
                            </Text>
                            <Text style={{ fontSize: 12, color: isPeerTyping ? '#10b981' : friendStatus !== 'offline' ? ACTIVITY_STATUS_COLORS[friendStatus] : colors.mutedText, fontStyle: isPeerTyping ? 'italic' : 'normal' }}>
                                {isPeerTyping ? 'typing…' : friendStatus !== 'offline' ? ACTIVITY_STATUS_LABELS[friendStatus] : `@${friend.userName}`}
                            </Text>
                        </View>
                    </TouchableOpacity>
                ) : friendLookupPending ? (
                    <ChatHeaderIdentitySkeleton />
                ) : (
                    <View style={{ flex: 1 }} />
                )}

                <TouchableOpacity onPress={() => handleStartCall('audio')} disabled={isCallingBlocked} hitSlop={6} accessibilityRole="button" accessibilityLabel="Start voice call" style={{ padding: 8, opacity: isCallingBlocked ? 0.35 : 1 }}>
                    <Icon name="phone" size={20} color="#10b981" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleStartCall('video')} disabled={isCallingBlocked} hitSlop={6} accessibilityRole="button" accessibilityLabel="Start video call" style={{ padding: 8, opacity: isCallingBlocked ? 0.35 : 1 }}>
                    <Icon name="video" size={20} color="#10b981" />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setShowSettings(true)} hitSlop={6} accessibilityRole="button" accessibilityLabel="Chat settings" style={{ padding: 8 }}>
                    <Icon name="settings" size={20} color={colors.icon} />
                </TouchableOpacity>
            </View>
            )}
            <DirectPinnedBar messages={pinnedMessages} onOpen={handleOpenMessage} />

            {/* ── Messages & Background Wallpaper ───────────────────────── */}
            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'padding'}
                style={{ flex: 1 }}
                keyboardVerticalOffset={0}
            >
                <View style={{ flex: 1, position: 'relative' }}>
                    {/* Background Wallpaper (custom image or random sticker) */}
                    {wallpaperUri ? (
                        <Image
                            source={{ uri: wallpaperUri }}
                            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.25 }}
                            resizeMode="cover"
                        />
                    ) : randomStickerBg ? (
                        <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
                            <Image
                                source={{ uri: randomStickerBg }}
                                style={{ width: 220, height: 220, opacity: 0.18 }}
                                resizeMode="contain"
                            />
                        </View>
                    ) : null}

                    {messages.length > 0 ? (
                    <View style={{ flex: 1 }}>
                    <FlatList
                        // A new window (jump to a reply, or back to the latest) re-anchors the list from scratch.
                        key={`chat-window-${windowKey}`}
                        ref={listRef}
                        data={listMessages}
                        inverted
                        extraData={renderMessage}
                        keyExtractor={getMsgId}
                        style={{ flex: 1, backgroundColor: activeBg ? 'transparent' : colors.canvas }}
                        contentContainerStyle={messageListContentStyle}
                        showsVerticalScrollIndicator={false}
                        renderItem={renderMessage}
                        renderScrollComponent={renderMessageScrollView}
                        // A jump window is small (~40 rows): render it all so the target can be centered exactly.
                        initialNumToRender={pendingCenter.id ? listMessages.length : undefined}
                        onContentSizeChange={handleListContentSizeChange}
                        onScrollToIndexFailed={handleScrollToIndexFailed}
                        // Keeps the reader's place when newer messages are added below; follows new messages only
                        // while at the newest message (not in a jumped-to window).
                        maintainVisibleContentPosition={{
                            minIndexForVisible: 0,
                            autoscrollToTopThreshold: timelineMode === 'live' ? 80 : undefined,
                        }}
                        // Inverted: the end is the top (older messages), the start is the bottom (newer ones).
                        onEndReached={hasOlder ? handleReachedOldest : undefined}
                        onEndReachedThreshold={0.5}
                        onStartReached={timelineMode === 'detached' && hasNewer ? handleReachedNewest : undefined}
                        onStartReachedThreshold={0.5}
                        onScroll={handleListScroll}
                        scrollEventThrottle={64}
                        ListFooterComponent={loadingOlder ? (
                            <ActivityIndicator style={{ marginVertical: 10 }} color={colors.accent} />
                        ) : null}
                        // Inverted list: the header sits at the bottom, under the newest message.
                        ListHeaderComponent={(
                            <>
                                {/* Right under the newest message; not inside a jumped-to window of older messages. */}
                                {isPeerTyping && timelineMode === 'live' && friend ? (
                                    <TypingIndicator people={[{ userId: friend.uid, firstName: friend.firstName ?? 'Friend', profileImage: friend.profilePicture }]} />
                                ) : null}
                                {loadingNewer ? <ActivityIndicator style={{ marginVertical: 10 }} color={colors.accent} /> : null}
                                {callElsewhereNotice ? (
                                    <View accessibilityRole="text" accessibilityLiveRegion="polite" style={{ alignItems: 'center', marginVertical: 10, paddingHorizontal: 12 }}>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(100,116,139,0.1)', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6, gap: 6 }}>
                                            <Icon name="phone-call" size={12} color="#10b981" />
                                            <Text style={{ fontSize: 12, color: colors.mutedText, fontWeight: '500' }}>{callElsewhereNotice}</Text>
                                        </View>
                                    </View>
                                ) : null}
                            </>
                        )}
                    />
                    {showJumpToLatest ? (
                        <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={newWhileDetached > 0 ? `Jump to latest, ${newWhileDetached} new` : 'Jump to latest message'}
                            onPress={handleJumpToLatest}
                            style={{ position: 'absolute', right: 14, bottom: 14, width: 42, height: 42, borderRadius: 21, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } }}
                        >
                            <Icon name="chevrons-down" size={20} color={colors.text} />
                            {newWhileDetached > 0 ? (
                                <View style={{ position: 'absolute', top: -6, right: -4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center' }}>
                                    <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>{newWhileDetached > 99 ? '99+' : newWhileDetached}</Text>
                                </View>
                            ) : null}
                        </TouchableOpacity>
                    ) : null}
                    </View>
                    ) : isLoading ? (
                        <ChatConversationSkeleton transparent={Boolean(activeBg)} />
                    ) : (
                        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: activeBg ? 'transparent' : colors.canvas, paddingHorizontal: 32 }}>
                            {messageError ? (
                                <>
                                    <Icon name="alert-triangle" size={34} color={colors.destructive} />
                                    <Text style={{ color: colors.destructiveText, textAlign: 'center', fontWeight: '700', marginTop: 12 }}>
                                        {messageError}
                                    </Text>
                                    <TouchableOpacity onPress={() => void reloadMessages()} style={{ marginTop: 14, borderRadius: 999, backgroundColor: colors.accent, paddingHorizontal: 18, paddingVertical: 10 }}>
                                        <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Retry</Text>
                                    </TouchableOpacity>
                                </>
                            ) : (
                                <>
                                    <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: colors.successSurface, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                                        <Icon name="message-circle" size={36} color={colors.accent} />
                                    </View>
                                    <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text, marginBottom: 6 }}>Start a conversation</Text>
                                    <Text style={{ fontSize: 14, color: colors.mutedText, textAlign: 'center' }}>
                                        Say hello to <Text style={{ color: colors.accentText, fontWeight: '600' }}>{friend?.firstName ?? 'your friend'}</Text>!
                                    </Text>
                                </>
                            )}
                        </View>
                    )}
                </View>

                {selection.isSelecting ? (
                    <MessageSelectionBar
                        count={selection.selected.length}
                        canForward
                        isEverythingStarred={selection.selected.length > 0 && selection.selected.every((message) => starredMessageIds.has(getMsgId(message)))}
                        onForward={() => { handleForward(selection.selected); selection.stop(); }}
                        onToggleStar={() => { toggleStars(selection.selected); selection.stop(); }}
                        onCopy={handleCopySelected}
                        onDelete={() => setIsDeletingSelected(true)}
                    />
                ) : (
                <ChatComposer
                    hasOwnMediaOptions
                    attachOptions={attachOptions}
                    draft={draft}
                    placeholder={`Message ${friend?.firstName ?? ''}...`}
                    disabledReason={blockState.isBlockedByMe ? `You blocked ${friend?.firstName ?? 'this person'}.` : isBlocked ? 'You cannot message this person.' : null}
                    disabledTone="neutral"
                    disabledAction={blockState.isBlockedByMe ? { label: 'Unblock', busyLabel: 'Unblocking…', isBusy: isUnblocking, onPress: () => void handleUnblock() } : undefined}
                    attachment={attachment}
                    uploadProgress={uploadProgress}
                    voiceNoteUpload={voiceNoteUpload}
                    onCancelUpload={cancelUpload}
                    isSending={isSending}
                    replyTo={replyTo ? { name: replyTo.senderId === currentUserId ? 'yourself' : replyTo.group?.originalSenderName || friend?.firstName || '', preview: `${replyTo.group?.groupName ? `${replyTo.group.groupName}: ` : ''}${describeMessageForReply(replyTo)}` } : null}
                    onCancelReply={() => setReplyTo(null)}
                    editingText={editingMessage?.message ?? null}
                    onCancelEdit={() => { setEditingMessage(null); endEdit(); }}
                    onChangeText={handleMessageTextChange}
                    onSend={() => void handleSend()}
                    onSendVoiceNote={(uri, seconds) => void handleSendVoiceNote(uri, seconds)}
                    onStickerSelect={(sticker) => void handleStickerSelect(sticker)}
                />
                )}
            </KeyboardAvoidingView>

            {/* ── Document Preview Modal ─────────────────────────────────── */}
            <DocumentPreviewModal
                visible={Boolean(previewDocAttachment)}
                attachment={previewDocAttachment}
                onClose={() => setPreviewDocAttachment(null)}
            />

            {/* ── Settings Menu ─────────────────────────────────────────── */}
            {friend && (
                <ChatSettingsMenu
                    visible={showSettings}
                    onClose={() => setShowSettings(false)}
                    userName={friend.userName ?? ''}
                    friendId={friendId ?? ''}
                    currentUserId={currentUserId}
                    onDeleteChat={handleDeleteChat}
                    onOpenChatMedia={() => setShowMediaPanel(true)}
                    onOpenStarred={() => setShowStarred(true)}
                    onOpenSearch={() => setSheet({ kind: 'search' })}
                    onBlockChange={(isBlockedByMe) => setBlockState((current) => ({ ...current, isBlockedByMe }))}
                    onUploadWallpaper={handleUploadWallpaper}
                    onResetWallpaper={handleResetWallpaper}
                    hasCustomWallpaper={Boolean(wallpaperUri)}
                />
            )}

            {/* ── Starred messages (website settings menu) ─────────────── */}
            <Modal visible={showStarred} transparent animationType="slide" onRequestClose={() => setShowStarred(false)}>
                <Pressable onPress={() => setShowStarred(false)} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.modalScrim }}>
                    <Pressable style={{ maxHeight: '75%', backgroundColor: colors.surface, ...SHEET_COLUMN, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 32 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
                            <Icon name="star" size={18} color="#f59e0b" />
                            <Text style={{ flex: 1, marginLeft: 8, color: colors.text, fontSize: 17, fontWeight: '900' }}>Starred messages</Text>
                            <TouchableOpacity accessibilityLabel="Close starred messages" accessibilityRole="button" hitSlop={10} onPress={() => setShowStarred(false)} style={{ padding: 4 }}><Icon name="x" size={20} color={colors.mutedText} /></TouchableOpacity>
                        </View>
                        <FlatList
                            data={starredList.starred}
                            keyExtractor={getMsgId}
                            ListFooterComponent={starredList.isLoading ? <ActivityIndicator accessibilityLabel="Loading older starred messages" color={colors.accent} style={{ paddingVertical: 20 }} /> : null}
                            ListEmptyComponent={starredList.isLoading ? null : <Text style={{ color: colors.mutedText, paddingVertical: 24, textAlign: 'center' }}>No starred messages yet. Long-press a message and tap Star.</Text>}
                            renderItem={({ item }) => (
                                <TouchableOpacity
                                    accessibilityRole="button"
                                    accessibilityLabel="Go to this message"
                                    onPress={() => handleJumpToStarred(item)}
                                    style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}
                                >
                                    <Text style={{ color: colors.accentText, fontSize: 12, fontWeight: '800' }}>{item.senderId === currentUserId ? 'You' : friend?.firstName ?? 'Friend'} · {new Date(item.timestamp.seconds * 1000).toLocaleString()}</Text>
                                    <Text style={{ color: colors.text, marginTop: 3 }}>{item.message || (item.attachment ? 'Attachment' : item.stickerUrl || item.stickerData ? 'Sticker' : item.audioUrl || item.voiceNoteData ? 'Voice message' : 'Message')}</Text>
                                </TouchableOpacity>
                            )}
                        />
                    </Pressable>
                </Pressable>
            </Modal>

            {reportMessage ? (
                <ReportPostModal
                    visible
                    onClose={() => setReportMessage(null)}
                    target={{
                        contentType: 'message',
                        targetId: getMsgId(reportMessage),
                        reportedUserId: reportMessage.senderId,
                        chatId: chatRoomId,
                        routePath: `/chat/${friendId ?? ''}`,
                        previewText: reportMessage.message || 'Attachment',
                        label: 'message',
                    }}
                />
            ) : null}

            {/* ── Chat Media Panel ──────────────────────────────────────── */}
            {friend && (
                <ChatMediaPanel
                    visible={showMediaPanel}
                    onClose={() => setShowMediaPanel(false)}
                    messages={messages}
                    friendName={`${friend.firstName} ${friend.lastName}`}
                    onImagePress={(photo) => {
                        setShowMediaPanel(false);
                        afterModalClose(() => setLightboxPhoto(photo));
                    }}
                    onJumpToMessage={(messageId) => {
                        setShowMediaPanel(false);
                        const message = messagesById.get(messageId);
                        if (message) handleOpenMessage(message);
                    }}
                />
            )}

            {/* ── Forward Message Modal ─────────────────────────────────── */}
            {forwardedMessages.length > 0 ? <ForwardSheet messages={forwardedMessages} userId={currentUserId} chatId="" onClose={() => setForwardedMessages([])} /> : null}

            {sheet?.kind === 'search' ? <DirectSearchSheet peerId={friendId ?? ''} peerName={friend?.firstName ?? 'Friend'} viewerId={currentUserId} onOpen={handleOpenMessage} onClose={() => setSheet(null)} /> : null}
            {sheet?.kind === 'location' ? <ShareLocationSheet onSend={(location) => void handleSendCard({ location })} onSendName={(placeName) => void handleSendCard({ placeName })} onClose={() => setSheet(null)} /> : null}
            {sheet?.kind === 'contact' ? <ShareContactSheet onSend={({ userId, name, userName, profileImage }) => void handleSendCard({ contact: { userId, name, userName, profileImage } })} onClose={() => setSheet(null)} /> : null}
            {sheet?.kind === 'pin' ? <PinDurationSheet onPin={(durationMs) => void togglePin(sheet.message, true, durationMs)} onClose={() => setSheet(null)} /> : null}
            {sheet?.kind === 'album' ? <AlbumViewer messages={sheet.album.map((item) => ({ id: getMsgId(item), message: item.message, attachment: item.attachment }))} index={sheet.index} actionsOf={albumActionsOf} onClose={() => setSheet(null)} /> : null}
            {sheet?.kind === 'reactions' ? (
                <PeopleSectionsSheet
                    title="Reactions"
                    emptyText="No reactions."
                    sections={Object.entries(messagesById.get(getMsgId(sheet.message))?.reactions ?? {}).map(([emoji, userIds]) => ({
                        key: emoji,
                        title: emoji,
                        people: userIds.map((userId) => (userId === currentUserId
                            ? { userId, name: 'You', image: '' }
                            : { userId, name: [friend?.firstName, friend?.lastName].filter(Boolean).join(' ') || 'Friend', image: friend?.profilePicture ?? '' })),
                    }))}
                    onClose={() => setSheet(null)}
                />
            ) : null}
            {media.isPreparingAlbum || media.album.length > 0 ? (
                <AlbumPreviewSheet files={media.album} isPreparing={media.isPreparingAlbum} startCaption={editingMessage ? '' : draft.get()} onRemove={media.removeFromAlbum} onSend={(caption) => void handleSendAlbum(caption)} onClose={media.clearAlbum} />
            ) : null}
            <DeleteMessageModal
                visible={isDeletingSelected}
                count={selection.selected.length}
                onDeleteForMe={() => { void deleteMessages(selection.selected, false); selection.stop(); }}
                onDeleteForEveryone={selection.selected.length > 0 && selection.selected.every((message) => message.senderId === currentUserId) ? () => { void deleteMessages(selection.selected, true); selection.stop(); } : undefined}
                onClose={() => setIsDeletingSelected(false)}
            />

            <DeleteMessageModal
                visible={photoToDelete !== null}
                count={1}
                onDeleteForMe={() => { if (photoToDelete) void deleteMessages([photoToDelete], false); setPhotoToDelete(null); }}
                onDeleteForEveryone={photoToDelete?.senderId === currentUserId ? () => { if (photoToDelete) void deleteMessages([photoToDelete], true); setPhotoToDelete(null); } : undefined}
                onClose={() => setPhotoToDelete(null)}
            />

            <ChatVideoViewer
                url={videoViewer?.url ?? null}
                title={videoViewer?.fileName}
                onClose={() => setVideoViewer(null)}
                onSave={() => { if (videoViewer) void saveChatFile(videoViewer); }}
            />

            {/* ── Image Lightbox ────────────────────────────────────────── */}
            {lightboxPhoto ? <ChatPhotoViewer photo={lightboxPhoto} onClose={() => setLightboxPhoto(null)} /> : null}

            {/* ── Action / Feedback Dialog ──────────────────────────────── */}
            <CustomModal
                visible={chatModal.visible}
                type={chatModal.type}
                title={chatModal.title}
                message={chatModal.message}
                confirmText={chatModal.confirmText}
                cancelText={chatModal.cancelText}
                onConfirm={chatModal.onConfirm}
                onClose={() => setChatModal((prev) => ({ ...prev, visible: false }))}
            />
        </SafeAreaView>
    );
}
