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
    Modal,
    Pressable,
    FlatList,
    ScrollView,
    type NativeScrollEvent,
    type NativeSyntheticEvent,
    type ScrollViewProps,
} from 'react-native';
import { toast } from 'sonner-native';
import ReportPostModal from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/ReportPostModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image as ExpoImage } from 'expo-image';
import Icon from 'react-native-vector-icons/Feather';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthService, type UserProfile } from '@/lib/services/AuthService';
import { messagingService, ChatUploadCancelledError, type FullMessage, type Attachment, type OutgoingContent, type VoiceNoteData } from '@/lib/messaging/MessagingService';
import { describeMessageForReply, replyPreviewText } from '@/lib/messaging/replyPreview';
import ChatVideoViewer from '@/components/chat/ChatVideoViewer';
import { chatFileShareService } from '@/lib/services/ChatFileShareService';
import { voiceNotePlaybackService } from '@/lib/services/VoiceNotePlaybackService';
import { RelationshipService } from '@/lib/services/RelationshipService';
import { StickerService } from '@/lib/sticker/StickerService';
import { getLocalStickerSource } from '@/assets/images/stickers/stickerMap';
import { ChatSettingsMenu } from '@/components/chat/ChatSettingsMenu';
import { ChatMediaPanel } from '@/components/chat/ChatMediaPanel';
import { ForwardMessageModal } from '@/components/chat/ForwardMessageModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { DocumentPreviewModal } from '@/components/chat/DocumentPreviewModal';
import { ChatDraft, isSameChatProfile } from '@/lib/messaging/ChatDraft';
import ChatComposer from '@/components/chat/ChatComposer';
import MessageBubble from '@/components/chat/MessageBubble';
import { useChatAttachment } from '@/lib/hooks/useChatAttachment';
import { useChatSender, type ChatSendTarget } from '@/lib/hooks/useChatSender';
import { describeChatBusy, notifyBusy } from '@/lib/messaging/chatBusy';
import { findReplyTarget, formatMessageTime, getMsgId, readReplySeconds } from '@/lib/messaging/chatMessageHelpers';
import UserAvatar from '@/components/ui/UserAvatar';
import CustomModal, { type CustomModalType } from '@/components/ui/CustomModal';
import type { ReplyReference } from '@/lib/types/message';
import type { Sticker } from '@/lib/types/sticker';
import { useSimpleChatMessages } from '@/lib/hooks/useSimpleChatMessages';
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

const authService = AuthService.getInstance();
const relationshipService = RelationshipService.getInstance();
const stickerService = StickerService.getInstance();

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

// ─── System Message Renderer ─────────────────────────────────────────────────

type SystemMessageProps = {
    msg: FullMessage;
    currentUserId: string;
    friendFirstName: string;
    onJoinCall: (type: 'audio' | 'video') => void;
    callActive: boolean;
};

function SystemMessage({ msg, currentUserId, friendFirstName, onJoinCall, callActive }: SystemMessageProps) {
    const { colors } = useAppTheme();
    const isOwn = msg.senderId === currentUserId;

    if (msg.message === '[SYS:CALL_ENDED]') {
        return (
            <View style={{ alignItems: 'center', marginVertical: 10, paddingHorizontal: 12 }}>
                <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: 'rgba(100,116,139,0.1)',
                    borderRadius: 20,
                    paddingHorizontal: 14,
                    paddingVertical: 6,
                    gap: 6,
                }}>
                    <Icon name="phone-off" size={12} color="#94a3b8" />
                    <Text style={{ fontSize: 12, color: colors.mutedText, fontWeight: '500' }}>
                        Call ended · {formatMessageTime(msg.timestamp)}
                    </Text>
                </View>
            </View>
        );
    }

    const isVideo = msg.message === '[SYS:VIDEO_CALL_INVITE]';
    const isVoice = msg.message === '[SYS:VOICE_CALL_INVITE]';

    if (isVideo || isVoice) {
        return (
            <View style={{
                alignItems: isOwn ? 'flex-end' : 'flex-start',
                paddingHorizontal: 12,
                marginVertical: 4,
            }}>
                <View style={{
                    backgroundColor: isOwn ? '#10b981' : colors.elevated,
                    borderRadius: 16,
                    borderWidth: isOwn ? 0 : 1,
                    borderColor: colors.border,
                    padding: 16,
                    alignItems: 'center',
                    minWidth: 200,
                    maxWidth: 260,
                    shadowColor: '#000',
                    shadowOffset: { width: 0, height: 2 },
                    shadowOpacity: 0.07,
                    shadowRadius: 8,
                    elevation: 2,
                }}>
                    <View style={{
                        width: 56,
                        height: 56,
                        borderRadius: 28,
                        backgroundColor: isOwn ? 'rgba(255,255,255,0.2)' : '#f0fdf4',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 10,
                    }}>
                        <Icon name={isVideo ? 'video' : 'phone'} size={24} color={isOwn ? '#ffffff' : '#10b981'} />
                    </View>

                    <Text style={{ fontSize: 15, fontWeight: '700', color: isOwn ? '#ffffff' : colors.text, textAlign: 'center', marginBottom: 4 }}>
                        {isOwn
                            ? `You started a ${isVideo ? 'video' : 'voice'} call`
                            : `${friendFirstName} is calling you...`}
                    </Text>

                    {callActive ? (
                        <>
                            {!isOwn ? (
                                <TouchableOpacity
                                    onPress={() => onJoinCall(isVideo ? 'video' : 'audio')}
                                    style={{
                                        marginTop: 10,
                                        backgroundColor: '#10b981',
                                        borderRadius: 12,
                                        paddingHorizontal: 24,
                                        paddingVertical: 10,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 8,
                                    }}
                                >
                                    <Icon name={isVideo ? 'video' : 'phone'} size={16} color="#ffffff" />
                                    <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 14 }}>Join Call</Text>
                                </TouchableOpacity>
                            ) : (
                                <TouchableOpacity
                                    onPress={() => onJoinCall(isVideo ? 'video' : 'audio')}
                                    style={{
                                        marginTop: 10,
                                        backgroundColor: 'rgba(255,255,255,0.2)',
                                        borderRadius: 12,
                                        paddingHorizontal: 24,
                                        paddingVertical: 10,
                                        borderWidth: 1,
                                        borderColor: 'rgba(255,255,255,0.35)',
                                    }}
                                >
                                    <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 14 }}>Rejoin Call</Text>
                                </TouchableOpacity>
                            )}
                        </>
                    ) : (
                        <View style={{
                            marginTop: 10,
                            backgroundColor: isOwn ? 'rgba(255,255,255,0.15)' : 'rgba(100,116,139,0.1)',
                            borderRadius: 12,
                            paddingHorizontal: 20,
                            paddingVertical: 9,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                        }}>
                            <Icon name="phone-off" size={14} color={isOwn ? 'rgba(255,255,255,0.7)' : '#94a3b8'} />
                            <Text style={{ color: isOwn ? 'rgba(255,255,255,0.8)' : '#94a3b8', fontSize: 13, fontWeight: '600' }}>
                                Call Ended
                            </Text>
                        </View>
                    )}
                </View>
            </View>
        );
    }

    return null;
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
    const messages = useMemo(
        () => loadedMessages.filter((message) => !(message.deletedFor ?? []).includes(currentUserId)),
        [currentUserId, loadedMessages],
    );
    const listRef = useRef<FlatList<FullMessage>>(null);
    // Newest first for the inverted list, so the newest message sits at the bottom.
    const listMessages = useMemo(() => [...messages].reverse(), [messages]);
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
    const { isPeerTyping, notifyTyping, stopTyping } = useTypingIndicator(chatRoomId, friendId ?? '');
    // Live online / busy / away / working / offline, as they picked it, while they're using Ourlime.
    const friendIdList = useMemo(() => (friendId ? [friendId] : []), [friendId]);
    const friendStatuses = useActivityStatuses(friendIdList);
    const friendStatus = friendId ? friendStatuses[friendId] ?? friendPresence?.status ?? 'offline' : 'offline';
    const [replyTo, setReplyTo] = useState<FullMessage | null>(null);
    const [isSending, setIsSending] = useState(false);
    // Website parity: starred messages, editing your own messages, reporting a message.
    const [starredMessageIds, setStarredMessageIds] = useState<Set<string>>(new Set());
    const [editingMessage, setEditingMessage] = useState<FullMessage | null>(null);
    const [reportMessage, setReportMessage] = useState<FullMessage | null>(null);
    const [showStarred, setShowStarred] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
    const [videoViewer, setVideoViewer] = useState<Attachment | null>(null);
    const [wallpaperUri, setWallpaperUri] = useState<string | null>(null);
    const [randomStickerBg, setRandomStickerBg] = useState<string | null>(null);
    const [isBlocked, setIsBlocked] = useState(false);
    const [showMediaPanel, setShowMediaPanel] = useState(false);
    const [forwardMessage, setForwardMessage] = useState<FullMessage | null>(null);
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
        relationshipService.checkBlockStatus(currentUserId, friendId).then(({ isBlockedByMe, isBlockedByOther }: { isBlockedByMe: boolean; isBlockedByOther: boolean }) => {
            setIsBlocked(isBlockedByMe || isBlockedByOther);
        });
    }, [friendId, currentUserId]);

    const getCallActiveForMessage = useCallback((index: number): boolean => {
        for (let newerIndex = index + 1; newerIndex < messages.length; newerIndex += 1) {
            if (messages[newerIndex].message === '[SYS:CALL_ENDED]') return false;
        }
        // In a jumped-to window the newer messages aren't loaded, so an old invite can't be shown as joinable.
        return timelineMode === 'live';
    }, [messages, timelineMode]);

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
                { messageId: pending.id, timestampMillis: pending.timestamp.toMillis() },
            ),
        };
    }, [currentUserId, friendId]);
    const { uploadProgress, voiceNoteUpload, send: sendMessage, needsUpload, retry: retrySend, cancelUpload } = useChatSender({ target: sendTarget, addMessage, removeMessage });
    const busyMessage = describeChatBusy({ uploadProgress, voiceNoteUpload, isPreparing: attachment.isPreparing, isSending });

    /** "Not sent. Tap to retry": the same message (same id, so it can't be saved twice) goes again. */
    const handleRetrySend = useCallback((message: FullMessage) => {
        const messageId = getMsgId(message);
        if (needsUpload(messageId) && busyMessage) { notifyBusy(busyMessage); return; }
        void retrySend(message, messageId)?.then(() => {
            void interactionFeedbackService.play('success');
        }, (error: unknown) => {
            console.error('[ChatScreen.handleRetrySend] Error:', error);
            toast.error('Still not sent. Check your connection and tap to try again.');
        });
    }, [busyMessage, needsUpload, retrySend]);

    // Send message
    const handleSend = useCallback(async () => {
        if (busyMessage) { notifyBusy(busyMessage); return; }
        const messageText = draft.get();
        if ((!messageText.trim() && !pendingAttachment) || !friendId || !currentUserId || isSending || isBlocked) return;
        if (editingMessage) {
            const target = editingMessage;
            const nextText = messageText.trim();
            if (!nextText || nextText === target.message) { setEditingMessage(null); draft.set(''); return; }
            setIsSending(true);
            setEditingMessage(null);
            draft.set('');
            try {
                await messagingService.editMessage(friendId, currentUserId, target.timestamp.seconds, nextText, target.id);
                await refreshMessage(target);
                toast.success('Message edited');
            } catch (error: unknown) {
                console.error('[ChatScreen.editMessage] Error:', error);
                draft.set(nextText);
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

        let replyRef: ReplyReference | undefined;
        if (replyTo) {
            replyRef = {
                messageId: getMsgId(replyTo),
                originalMessage: describeMessageForReply(replyTo),
                originalSenderId: replyTo.senderId,
                originalTimestamp: replyTo.timestamp,
            };
        }
        setReplyTo(null);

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
    }, [busyMessage, draft, friendId, currentUserId, isSending, replyTo, pendingAttachment, isBlocked, editingMessage, refreshMessage, sendMessage, clearAttachment]);

    // Start a call
    const callCoordinator = useCallCoordinator();
    // Same account already calling / on a call with this friend from another device: show a pill and block calling.
    const thisDeviceCallId = useCallStore((state) => state.session?.id ?? null);
    const callElsewhereNotice = useCallElsewhereNotice(currentUserId, friendId, friend?.firstName || friend?.userName || 'them', thisDeviceCallId);
    const isCallingBlocked = isBlocked || callElsewhereNotice !== null;
    const handleStartCall = useCallback(async (type: 'audio' | 'video') => {
        if (!friendId || !currentUserId || isBlocked) return;
        await callCoordinator.startCall(friendId, type === 'audio' ? 'voice' : 'video');
    }, [callCoordinator, friendId, currentUserId, isBlocked]);

    /** Uploads a recorded voice note (voiceNotes/{uid}/…m4a) and sends it like the website does. */
    const handleSendVoiceNote = useCallback(async (uri: string, durationSeconds: number) => {
        if (voiceNoteUpload !== null) { notifyBusy('Your previous voice note is still sending…'); return; }
        if (!friendId || !currentUserId || isBlocked) return;
        // Shows at once, playable from the phone, with the sending clock while it uploads.
        const localVoiceNote: VoiceNoteData = { type: 'voiceNote', audioUrl: uri, audioDuration: Math.max(1, Math.round(durationSeconds)) };
        try {
            const serverMessage = await sendMessage({ text: '' }, { localFile: { kind: 'voiceNote', uri, durationSeconds }, preview: { text: '', voiceNoteData: localVoiceNote } });
            void conversationResourceService.patchConversation(currentUserId, friendId, {
                lastMessage: 'Voice note',
                lastMessageTime: serverMessage.timestamp,
                lastMessageSenderId: currentUserId,
                unreadCount: 0,
            });
            void interactionFeedbackService.play('success');
        } catch (error: unknown) {
            console.error('[ChatScreen.handleSendVoiceNote] Error:', error);
            toast.error('Voice note not sent. Tap it to try again.');
        }
    }, [currentUserId, friendId, isBlocked, sendMessage, voiceNoteUpload]);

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
            const serverMessage = await sendMessage({ text: '', stickerData });
            void conversationResourceService.patchConversation(currentUserId, friendId, {
                lastMessage: '🎨 Sticker',
                lastMessageTime: serverMessage.timestamp,
                lastMessageSenderId: currentUserId,
                unreadCount: 0,
            });
            void interactionFeedbackService.play('success');
        } catch (error: unknown) {
            console.error('[ChatScreen.handleStickerSelect] Error:', error);
            toast.error('Sticker not sent. Tap it to try again.');
        }
    }, [busyMessage, friendId, currentUserId, isBlocked, sendMessage]);

    const handleDelete = useCallback(async (msg: FullMessage, deleteForEveryone: boolean) => {
        if (!friendId || !currentUserId) return;
        try {
            await messagingService.deleteMessage(friendId, currentUserId, msg.timestamp.seconds, deleteForEveryone, msg.id);
            await refreshMessage(msg);
            toast.success(deleteForEveryone ? 'Deleted for everyone' : 'Deleted for you');
        } catch (error: unknown) {
            console.error('[ChatScreen.handleDelete] Error:', error);
            toast.error(error instanceof Error ? error.message : 'The message could not be deleted.');
        }
    }, [friendId, currentUserId, refreshMessage]);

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

    const handleForward = useCallback((msg: FullMessage) => {
        setForwardMessage(msg);
    }, []);

    useEffect(() => {
        if (!currentUserId || !friendId) return;
        messagingService.getStarredMessageIds(currentUserId, friendId)
            .then(setStarredMessageIds)
            .catch((error: unknown) => console.warn('[ChatScreen.loadStarred] Error:', error instanceof Error ? error.message : 'unavailable'));
    }, [currentUserId, friendId]);

    const handleToggleStar = useCallback((msg: FullMessage) => {
        if (!currentUserId || !friendId) return;
        const messageId = getMsgId(msg);
        const wasStarred = starredMessageIds.has(messageId);
        setStarredMessageIds((current) => { const next = new Set(current); if (wasStarred) next.delete(messageId); else next.add(messageId); return next; });
        messagingService.setMessageStarred(currentUserId, friendId, messageId, !wasStarred)
            .then(() => toast.success(wasStarred ? 'Message unstarred' : 'Message starred'))
            .catch((error: unknown) => {
                console.error('[ChatScreen.toggleStar] Error:', error);
                setStarredMessageIds((current) => { const next = new Set(current); if (wasStarred) next.add(messageId); else next.delete(messageId); return next; });
                toast.error('Could not update starred message');
            });
    }, [currentUserId, friendId, starredMessageIds]);

    const handleEditRequest = useCallback((msg: FullMessage) => {
        setReplyTo(null);
        setEditingMessage(msg);
        draft.set(msg.message);
    }, [draft]);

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
        setHighlightedId(getMsgId(messages[index]));
        listRef.current?.scrollToIndex({ index: messages.length - 1 - index, animated: true, viewPosition: 0.5 });
    }, [messages]);

    // WhatsApp-style: tapping a reply's quote goes to the original. If it isn't loaded, only the messages around
    // it are loaded (not everything in between); scrolling then pages older/newer from there.
    const handleJumpToReply = useCallback(async (reply: ReplyReference) => {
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
    }, [jumpToMessage, messages, scrollToLoadedMessage]);

    // The bubbles get a callback that never changes, so a new message doesn't redraw every bubble in the list.
    const jumpToReplyRef = useRef(handleJumpToReply);
    useEffect(() => {
        jumpToReplyRef.current = handleJumpToReply;
    }, [handleJumpToReply]);
    const handlePressReply = useCallback((reply: ReplyReference) => jumpToReplyRef.current(reply), []);

    const handleJumpToStarred = useCallback((message: FullMessage) => {
        setShowStarred(false);
        const index = messages.findIndex((candidate) => getMsgId(candidate) === getMsgId(message));
        if (index >= 0) scrollToLoadedMessage(index);
    }, [messages, scrollToLoadedMessage]);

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
        const index = listMessages.findIndex((message) => getMsgId(message) === pendingCenter.id);
        setPendingCenter((current) => ({ ...current, id: null }));
        if (index >= 0) listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 });
    }, [listMessages, pendingCenter.id]);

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

    const renderMessage = useCallback(({ item: message, index }: { item: FullMessage; index: number }) => {
        const isCallEnded = message.message === '[SYS:CALL_ENDED]';
        const isCallInvite = message.message === '[SYS:VIDEO_CALL_INVITE]' || message.message === '[SYS:VOICE_CALL_INVITE]';

        if (isCallEnded || isCallInvite) {
            return (
                <SystemMessage
                    msg={message}
                    currentUserId={currentUserId}
                    friendFirstName={friend?.firstName ?? 'Friend'}
                    onJoinCall={handleStartCall}
                    callActive={isCallInvite ? getCallActiveForMessage(messages.length - 1 - index) : false}
                />
            );
        }

        if (!friend) return null;
        return (
            <MessageBubble
                msg={message}
                currentUserId={currentUserId}
                senderName={friend.firstName ?? 'U'}
                senderImage={friend.profilePicture}
                replyAuthorName={message.replyTo?.originalSenderId === currentUserId ? 'You' : friend.firstName}
                isRead={message.status === 'read'}
                onReply={setReplyTo}
                onDelete={handleDelete}
                onReact={handleReact}
                onForward={handleForward}
                onImagePress={setLightboxUrl}
                onPreviewDoc={setPreviewDocAttachment}
                onOpenVideo={setVideoViewer}
                replyPreview={message.replyTo ? replyPreviewText(message.replyTo.originalMessage, messagesById.get(message.replyTo.messageId)) : null}
                onPressReply={handlePressReply}
                isHighlighted={highlightedId === getMsgId(message)}
                animateEntry={timelineMode === 'live' && index === 0}
                isStarred={starredMessageIds.has(getMsgId(message))}
                onToggleStar={handleToggleStar}
                onEdit={handleEditRequest}
                onReport={setReportMessage}
                onRetry={handleRetrySend}
            />
        );
    }, [currentUserId, friend, getCallActiveForMessage, handleDelete, handleForward, handlePressReply, handleReact, handleStartCall, highlightedId, messages.length, messagesById, starredMessageIds, handleToggleStar, handleEditRequest, handleRetrySend, timelineMode]);

    const activeBg = wallpaperUri ?? randomStickerBg;

    return (
        <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
            <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />

            {/* ── Header ────────────────────────────────────────────────── */}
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
                        extraData={highlightedId}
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

                <ChatComposer
                    draft={draft}
                    placeholder={`Message ${friend?.firstName ?? ''}...`}
                    disabledReason={isBlocked ? `You cannot send messages to @${friend?.userName ?? 'user'} due to block restrictions.` : null}
                    attachment={attachment}
                    uploadProgress={uploadProgress}
                    voiceNoteUpload={voiceNoteUpload}
                    onCancelUpload={cancelUpload}
                    isSending={isSending}
                    replyTo={replyTo ? { name: replyTo.senderId === currentUserId ? 'yourself' : friend?.firstName ?? '', preview: describeMessageForReply(replyTo) } : null}
                    onCancelReply={() => setReplyTo(null)}
                    editingText={editingMessage?.message ?? null}
                    onCancelEdit={() => { setEditingMessage(null); draft.set(''); }}
                    onChangeText={handleMessageTextChange}
                    onSend={() => void handleSend()}
                    onSendVoiceNote={(uri, seconds) => void handleSendVoiceNote(uri, seconds)}
                    onStickerSelect={(sticker) => void handleStickerSelect(sticker)}
                />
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
                    onUploadWallpaper={handleUploadWallpaper}
                    onResetWallpaper={handleResetWallpaper}
                    hasCustomWallpaper={Boolean(wallpaperUri)}
                />
            )}

            {/* ── Starred messages (website settings menu) ─────────────── */}
            <Modal visible={showStarred} transparent animationType="slide" onRequestClose={() => setShowStarred(false)}>
                <Pressable onPress={() => setShowStarred(false)} style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.modalScrim }}>
                    <Pressable style={{ maxHeight: '75%', backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 32 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
                            <Icon name="star" size={18} color="#f59e0b" />
                            <Text style={{ flex: 1, marginLeft: 8, color: colors.text, fontSize: 17, fontWeight: '900' }}>Starred messages</Text>
                            <TouchableOpacity accessibilityLabel="Close starred messages" accessibilityRole="button" hitSlop={10} onPress={() => setShowStarred(false)} style={{ padding: 4 }}><Icon name="x" size={20} color={colors.mutedText} /></TouchableOpacity>
                        </View>
                        <FlatList
                            data={messages.filter((message) => starredMessageIds.has(getMsgId(message)))}
                            keyExtractor={getMsgId}
                            ListEmptyComponent={<Text style={{ color: colors.mutedText, paddingVertical: 24, textAlign: 'center' }}>No starred messages yet. Long-press a message and tap Star.</Text>}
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
                    onImagePress={(url) => {
                        setShowMediaPanel(false);
                        setLightboxUrl(url);
                    }}
                />
            )}

            {/* ── Forward Message Modal ─────────────────────────────────── */}
            <ForwardMessageModal
                visible={Boolean(forwardMessage)}
                onClose={() => setForwardMessage(null)}
                messageToForward={forwardMessage}
                currentUserId={currentUserId}
                onForwardSuccess={(name) => {
                    setChatModal({
                        visible: true,
                        type: 'success',
                        title: 'Message Forwarded',
                        message: `Message forwarded to ${name}.`,
                        confirmText: 'OK',
                    });
                }}
            />

            <ChatVideoViewer
                url={videoViewer?.url ?? null}
                title={videoViewer?.fileName}
                onClose={() => setVideoViewer(null)}
                onSave={() => {
                    if (!videoViewer) return;
                    void chatFileShareService.share(videoViewer.url, videoViewer.fileName, videoViewer.fileType).catch((error: unknown) => {
                        console.error('[ChatScreen.saveVideo] Error:', error);
                        toast.error('The video could not be saved.');
                    });
                }}
            />

            {/* ── Image Lightbox ────────────────────────────────────────── */}
            {lightboxUrl && (
                <Modal visible animationType="fade" transparent onRequestClose={() => setLightboxUrl(null)}>
                    <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' }} onPress={() => setLightboxUrl(null)}>
                        {/* Stickers that ship with the app open instantly from the bundle; others come from the image cache instead of downloading again. */}
                        <ExpoImage source={getLocalStickerSource(lightboxUrl) ?? { uri: lightboxUrl }} style={{ width: '100%', height: '80%' }} contentFit="contain" cachePolicy="memory-disk" transition={0} />
                        <TouchableOpacity onPress={() => setLightboxUrl(null)} style={{ position: 'absolute', top: 60, right: 20, padding: 12 }}>
                            <Icon name="x" size={26} color="#ffffff" />
                        </TouchableOpacity>
                    </Pressable>
                </Modal>
            )}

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
