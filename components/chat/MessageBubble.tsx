import { memo, useState, type ReactNode } from 'react';
import { Clipboard, Pressable, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInUp } from 'react-native-reanimated';
import Icon from 'react-native-vector-icons/Feather';
import { toast } from 'sonner-native';
import ChatDocumentBubble from '@/components/chat/ChatDocumentBubble';
import { ChatImageBubble, ChatVideoBubble } from '@/components/chat/ChatMediaBubbles';
import { DeleteMessageModal } from '@/components/chat/DeleteMessageModal';
import { formatFileSize, getAttachmentPreviewKind } from '@/components/chat/DocumentPreviewModal';
import { LinkPreviewMessage } from '@/components/chat/LinkPreviewMessage';
import MessageActionsModal, { type ChatMessageAction } from '@/components/chat/MessageActionsModal';
import MessageReactions from '@/components/chat/MessageReactions';
import MessageStatusLine from '@/components/chat/MessageStatusLine';
import MessageText from '@/components/chat/MessageText';
import StickerBubble from '@/components/chat/StickerBubble';
import SwipeToReply from '@/components/chat/SwipeToReply';
import { VoiceNotePlayer } from '@/components/chat/VoiceNotePlayer';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { formatMessageTime, getMsgId } from '@/lib/messaging/chatMessageHelpers';
import type { Attachment, FullMessage } from '@/lib/messaging/MessagingService';
import { findFirstUrl } from '@/lib/services/OpenGraphService';
import { sharedContentMessageService } from '@/lib/services/SharedContentMessageService';
import { normalizeStickerUrl } from '@/lib/sticker/StickerService';
import type { ReplyReference } from '@/lib/types/message';

/** The green of your own messages: white text on it is easy to read. */
const OWN_BUBBLE_GREEN = '#047857';

/** Keep every function and `actions` source stable (useCallback): the bubble redraws only when a prop changes. */
export type MessageBubbleProps = {
    /** A community chat message comes from toBubbleMessage (lib/messaging/groupChatBubble.ts). */
    msg: FullMessage;
    currentUserId: string;
    /** The sender's name and photo, for the avatar beside other people's messages (and the name, when shown). */
    senderName: string;
    senderImage?: string | null;
    /** Community chats: the sender's name above the first message of a run. */
    showSenderName?: boolean;
    /** Shown after the name: what this person does in the group. */
    senderTag?: string;
    senderColor?: string;
    /** Behind the first letter of someone without a photo. */
    avatarColor?: string;
    /** The time in the bubble. Default: the time of day, with the day when it was not today. */
    timeLabel?: string;
    /** False keeps the avatar's space empty, for the middle of a run. */
    showAvatar?: boolean;
    /** Whose message is quoted: "You" or their name. */
    replyAuthorName?: string;
    /** Quoted text for this message's reply box (voice notes / files have no text of their own). */
    replyPreview: string | null;
    onPressReply: (reply: ReplyReference) => void;
    /** Two ticks on your own message. */
    isRead: boolean;
    /** Briefly tinted after jumping to this message from a reply. */
    isHighlighted: boolean;
    /** Only the newest message animates in; older pages and jump windows appear without motion. */
    animateEntry: boolean;
    isStarred: boolean;
    showEdited?: boolean;
    deletedText?: string;
    /** Someone who may remove other people's messages (a chat admin). Your own can always be removed. */
    canDeleteForEveryone?: boolean;
    /** Replaces the text inside the bubble, e.g. a poll or a task card. Give its buttons `onLongPress`. Return null for an ordinary message. */
    renderContent?: (msg: FullMessage, isOwn: boolean, onLongPress?: () => void) => ReactNode;
    /** Draws the text between links, e.g. with @names in bold. Rendered inside a Text. */
    renderText?: (msg: FullMessage, text: string, isOwn: boolean) => ReactNode;
    /** More lines for the long-press menu, after the usual ones (Pin, Message info, Make a task). */
    extraActions?: (msg: FullMessage) => ChatMessageAction[];
    /** An action left out is not offered, e.g. replying where only admins may write. */
    onReply?: (msg: FullMessage) => void;
    onReact?: (msg: FullMessage, emoji: string) => void;
    /** Who reacted, by holding a reaction. */
    onShowReactions?: (msg: FullMessage) => void;
    onForward?: (msg: FullMessage) => void;
    onToggleStar?: (msg: FullMessage) => void;
    onEdit?: (msg: FullMessage) => void;
    onReport?: (msg: FullMessage) => void;
    /** Left out where single messages can't be deleted (business chats). */
    onDelete?: (msg: FullMessage, deleteForEveryone: boolean) => void;
    onImagePress: (url: string) => void;
    onPreviewDoc: (attachment: Attachment) => void;
    onOpenVideo: (attachment: Attachment) => void;
    /** Sends a message whose send failed again (its bubble shows "Not sent. Tap to retry"). */
    onRetry: (msg: FullMessage) => void;
    /** Takes a message that was not sent off the screen for good. Without it, holding such a message does nothing. */
    onDiscard?: (msg: FullMessage) => void;
};

// Same edit window the server enforces (ChatDataService EDIT_WINDOW_MS, GROUP_CHAT_LIMITS.editMinutes).
const MESSAGE_EDIT_WINDOW_MS = 20 * 60 * 1000;

/** One message, in 1:1 chats and community chats. Redraws only when its own props change. */
const MessageBubble = memo(MessageBubbleView);
export default MessageBubble;

function MessageBubbleView({
    msg, currentUserId, senderName, senderImage, showSenderName = false, senderTag, senderColor, avatarColor, timeLabel, showAvatar = true, replyAuthorName, replyPreview, onPressReply,
    isRead, isHighlighted, animateEntry, isStarred, showEdited = false, deletedText = 'This message was deleted', canDeleteForEveryone = false,
    renderContent, renderText, extraActions, onReply, onReact, onShowReactions, onForward, onToggleStar, onEdit, onReport, onDelete, onImagePress, onPreviewDoc, onOpenVideo, onRetry, onDiscard,
}: MessageBubbleProps) {
    const { colors } = useAppTheme();
    const [showActions, setShowActions] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const isOwn = msg.senderId === currentUserId;

    const attachmentKind = msg.attachment ? getAttachmentPreviewKind(msg.attachment) : null;
    const isImage = attachmentKind === 'image';
    const isVideo = attachmentKind === 'video';
    const isAudioFile = attachmentKind === 'audio';
    const isDoc = Boolean(msg.attachment) && !isImage && !isVideo && !isAudioFile;
    const hasText = msg.message?.trim().length > 0;
    const stickerUrl = normalizeStickerUrl(msg.stickerUrl ?? msg.stickerData?.stickerUrl);
    const isSticker = msg.type === 'sticker' || !!stickerUrl;
    const audioUrl = msg.audioUrl ?? msg.voiceNoteData?.audioUrl;
    const audioDuration = msg.audioDuration ?? msg.voiceNoteData?.audioDuration ?? 0;
    const isVoiceNote = msg.type === 'voiceNote' || !!audioUrl;
    const isDeleted = msg.isDeletedForEveryone;

    const sharedContent = hasText ? sharedContentMessageService.parse(msg.message) : null;
    const isSharedMediaCard = sharedContent?.kind === 'lime' || sharedContent?.kind === 'post';
    const visibleText = sharedContent?.visibleText ?? msg.message;
    const hasVisibleText = visibleText.trim().length > 0;
    // A shared Lime or post with no note shows as a bare card; with a note, card and note share one bubble.
    const isBareSharedCard = isSharedMediaCard && !hasVisibleText;
    const isCaptionedSharedCard = isSharedMediaCard && hasVisibleText;
    const detectedUrl = sharedContent?.sourceUrl ?? (hasText ? findFirstUrl(msg.message) : null);
    const isFailed = isOwn && msg.localState === 'failed';
    const hasMenu = isFailed ? onDiscard !== undefined : !isDeleted && !msg.localState && (onDelete !== undefined || hasText);
    const handleLongPress = hasMenu ? () => setShowActions(true) : undefined;
    const customContent = isDeleted ? null : renderContent?.(msg, isOwn, handleLongPress) ?? null;
    const canEdit = isOwn && hasText && !isSticker && !isVoiceNote && !msg.attachment && !customContent;
    const copyAction: ChatMessageAction[] = hasText ? [{ icon: 'copy', label: 'Copy text', onPress: () => { Clipboard.setString(msg.message); toast.success('Copied'); } }] : [];
    // Only words: the time goes beside the last line when there is room.
    const isTextOnly = hasVisibleText && !isDeleted && !msg.attachment && !isVoiceNote && !customContent && !detectedUrl && !isSharedMediaCard;
    const hasReactions = Object.keys(msg.reactions ?? {}).length > 0;
    const textColor = isOwn ? '#ffffff' : colors.text;

    // Built when the menu is open, so the 20-minute edit window is checked at that moment.
    const listActions = (): ChatMessageAction[] => (isFailed ? [{ icon: 'refresh-cw', label: 'Try again', onPress: () => onRetry(msg) }, ...copyAction] : [
        ...(onReply ? [{ icon: 'corner-up-left', label: 'Reply', onPress: () => onReply(msg) }] : []),
        ...(onForward ? [{ icon: 'corner-up-right', label: 'Forward', onPress: () => onForward(msg) }] : []),
        ...(onToggleStar ? [{ icon: 'star', label: isStarred ? 'Unstar' : 'Star', onPress: () => onToggleStar(msg) }] : []),
        ...(onEdit && canEdit && Date.now() - msg.timestamp.seconds * 1000 < MESSAGE_EDIT_WINDOW_MS ? [{ icon: 'edit-2', label: 'Edit', onPress: () => onEdit(msg) }] : []),
        ...copyAction,
        ...(extraActions?.(msg) ?? []),
        ...(onReport && !isOwn ? [{ icon: 'flag', label: 'Report', onPress: () => onReport(msg) }] : []),
    ]);

    const renderStatusLine = (isOnGreen: boolean, style?: StyleProp<ViewStyle>): ReactNode => (
        <MessageStatusLine
            time={timeLabel ?? formatMessageTime(msg.timestamp)}
            isOwn={isOwn}
            isOnGreen={isOnGreen}
            isRead={isRead}
            isStarred={isStarred && !isDeleted}
            isEdited={showEdited && msg.isEdited === true && !isDeleted}
            localState={msg.localState}
            style={style}
        />
    );

    const renderWords = (): ReactNode => (
        <MessageText
            text={visibleText}
            color={textColor}
            linkColor={isOwn ? '#ffffff' : colors.accentText}
            renderPart={renderText ? (text) => renderText(msg, text, isOwn) : undefined}
            onLongPress={handleLongPress}
        />
    );

    return (
        <Animated.View
            entering={animateEntry ? FadeInUp.springify().damping(18).stiffness(220) : undefined}
            style={{ backgroundColor: isHighlighted ? 'rgba(16,185,129,0.18)' : 'transparent' }}
        >
        <SwipeToReply onReply={onReply && !isDeleted && !msg.localState ? () => onReply(msg) : undefined}>
        <Pressable
            onLongPress={handleLongPress}
            style={{
                flexDirection: isOwn ? 'row-reverse' : 'row',
                alignItems: 'flex-end',
                marginBottom: 4,
                paddingHorizontal: 12,
            }}
        >
            {/* Level with the bubble, not with the reactions under it. */}
            {!isOwn && (
                <View style={{ marginRight: 6, marginBottom: hasReactions ? 34 : 2, width: 26 }}>
                    {showAvatar ? <UserAvatar userId={msg.senderId || undefined} profileImage={senderImage} firstName={senderName} size={26} backgroundColor={avatarColor} /> : null}
                </View>
            )}

            <View style={{ maxWidth: '78%' }}>
                {showSenderName && !isOwn ? (
                    <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '700', color: senderColor ?? colors.secondaryText, marginLeft: 4, marginBottom: 4 }}>{senderName}{senderTag ? <Text style={{ fontWeight: '400', color: colors.mutedText }}>{`  ${senderTag}`}</Text> : null}</Text>
                ) : null}
                {msg.replyTo && (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Go to the original message"
                        onPress={() => { if (msg.replyTo) onPressReply(msg.replyTo); }}
                        onLongPress={handleLongPress}
                        // The quote sits above the bubble (on the chat background), so it uses surface colours on both sides.
                        style={{
                            backgroundColor: colors.elevated,
                            borderWidth: 1,
                            borderColor: colors.border,
                            alignSelf: isOwn ? 'flex-end' : 'flex-start',
                            borderLeftWidth: 3,
                            borderLeftColor: colors.accentText,
                            borderRadius: 8,
                            padding: 7,
                            marginBottom: 4,
                        }}
                    >
                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.accentText, marginBottom: 2 }}>
                            {replyAuthorName}
                        </Text>
                        <Text style={{ fontSize: 12, color: colors.secondaryText }} numberOfLines={1}>
                            {replyPreview ?? msg.replyTo.originalMessage}
                        </Text>
                    </Pressable>
                )}

                {msg.isForwarded && !isDeleted && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                        <Icon name="corner-up-right" size={11} color={colors.mutedText} />
                        <Text style={{ fontSize: 11, color: colors.mutedText, marginLeft: 4, fontStyle: 'italic' }}>Forwarded</Text>
                    </View>
                )}

                {isSticker && stickerUrl ? (
                    <TouchableOpacity accessibilityRole="imagebutton" accessibilityLabel="Open sticker" onPress={() => onImagePress(stickerUrl)} onLongPress={handleLongPress}>
                        <StickerBubble
                            url={stickerUrl}
                            width={msg.stickerWidth ?? msg.stickerData?.stickerWidth ?? 160}
                            height={msg.stickerHeight ?? msg.stickerData?.stickerHeight ?? 160}
                        />
                        {renderStatusLine(false, { marginTop: 4 })}
                    </TouchableOpacity>
                ) : (
                    <View style={{
                        backgroundColor: isBareSharedCard ? 'transparent' : isOwn ? OWN_BUBBLE_GREEN : colors.elevated,
                        borderRadius: 18,
                        borderBottomRightRadius: isOwn ? 4 : 18,
                        borderBottomLeftRadius: isOwn ? 18 : 4,
                        paddingHorizontal: isBareSharedCard ? 0 : isCaptionedSharedCard ? 4 : isDeleted || isImage || isVideo || isVoiceNote ? 10 : 14,
                        paddingVertical: isBareSharedCard ? 0 : isCaptionedSharedCard ? 4 : 8,
                        borderWidth: isBareSharedCard || isOwn ? 0 : 1,
                        borderColor: isBareSharedCard ? 'transparent' : colors.border,
                        shadowColor: '#000',
                        shadowOffset: { width: 0, height: 1 },
                        shadowOpacity: isBareSharedCard ? 0 : 0.06,
                        shadowRadius: 4,
                        elevation: isBareSharedCard ? 0 : 1,
                    }}>
                        {isDeleted ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Icon name="trash-2" size={13} color={isOwn ? 'rgba(255,255,255,0.9)' : colors.mutedText} />
                                <Text style={{ fontSize: 13, fontStyle: 'italic', color: isOwn ? 'rgba(255,255,255,0.9)' : colors.mutedText }}>
                                    {deletedText}
                                </Text>
                            </View>
                        ) : (
                            <>
                                {isImage && msg.attachment && (
                                    <ChatImageBubble url={msg.attachment.url} spacingBelow={hasText ? 8 : 0} onPress={() => onImagePress(msg.attachment!.url)} onLongPress={handleLongPress} />
                                )}

                                {isVideo && msg.attachment && (
                                    <ChatVideoBubble url={msg.attachment.url} sizeLabel={formatFileSize(msg.attachment.fileSize)} spacingBelow={hasText ? 8 : 0} onPress={() => onOpenVideo(msg.attachment!)} onLongPress={handleLongPress} />
                                )}

                                {isAudioFile && msg.attachment && (
                                    <View style={{ marginBottom: hasText ? 8 : 0 }}>
                                        <VoiceNotePlayer audioUrl={msg.attachment.url} duration={0} isSentByMe={isOwn} fileName={msg.attachment.fileName} playbackId={`file:${getMsgId(msg)}`} onLongPress={handleLongPress} />
                                    </View>
                                )}

                                {isDoc && msg.attachment && (
                                    <ChatDocumentBubble attachment={msg.attachment} isOwn={isOwn} spacingBelow={hasText ? 8 : 0} onPreview={() => onPreviewDoc(msg.attachment!)} onLongPress={handleLongPress} />
                                )}

                                {isVoiceNote && audioUrl && (
                                    <VoiceNotePlayer
                                        audioUrl={audioUrl}
                                        duration={audioDuration}
                                        isSentByMe={isOwn}
                                        playbackId={`vn:${getMsgId(msg)}`}
                                        onLongPress={handleLongPress}
                                    />
                                )}

                                {customContent}

                                {isTextOnly ? (
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'flex-end', columnGap: 8 }}>
                                        {renderWords()}
                                        {renderStatusLine(isOwn)}
                                    </View>
                                ) : hasVisibleText && !isSharedMediaCard && !customContent ? renderWords() : null}

                                {/* OpenGraph Link Card */}
                                {detectedUrl && !customContent && (
                                    <LinkPreviewMessage url={detectedUrl} isOwn={isOwn} instanceId={getMsgId(msg)} onLongPress={handleLongPress} />
                                )}

                                {isCaptionedSharedCard && (
                                    <View style={{ paddingHorizontal: 8, paddingTop: 6 }}>{renderWords()}</View>
                                )}
                            </>
                        )}

                        {isTextOnly ? null : renderStatusLine(isOwn && !isBareSharedCard, { marginTop: 4, paddingHorizontal: isCaptionedSharedCard ? 6 : 0, paddingBottom: isCaptionedSharedCard ? 2 : 0 })}
                    </View>
                )}

                {isOwn && msg.localState === 'failed' && (
                    <TouchableOpacity
                        onPress={() => onRetry(msg)}
                        accessibilityRole="button"
                        accessibilityLabel="Message not sent. Tap to retry"
                        hitSlop={8}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4, alignSelf: 'flex-end' }}
                    >
                        <Ionicons name="refresh" size={13} color={colors.destructiveText} />
                        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.destructiveText }}>Not sent. Tap to retry</Text>
                    </TouchableOpacity>
                )}

                <MessageReactions reactions={msg.reactions} currentUserId={currentUserId} onReact={onReact ? (emoji) => onReact(msg, emoji) : undefined} onShowPeople={onShowReactions ? () => onShowReactions(msg) : undefined} />
            </View>

            <MessageActionsModal
                visible={showActions}
                actions={showActions ? listActions() : []}
                onReact={onReact && !isFailed ? (emoji) => onReact(msg, emoji) : undefined}
                onDelete={isFailed ? () => onDiscard?.(msg) : onDelete ? () => setShowDeleteModal(true) : undefined}
                onClose={() => setShowActions(false)}
            />

            <DeleteMessageModal
                visible={showDeleteModal}
                onDeleteForMe={() => onDelete?.(msg, false)}
                onDeleteForEveryone={isOwn || canDeleteForEveryone ? () => onDelete?.(msg, true) : undefined}
                onClose={() => setShowDeleteModal(false)}
            />
        </Pressable>
        </SwipeToReply>
        </Animated.View>
    );
}
