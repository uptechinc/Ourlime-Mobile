import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, Keyboard, Platform, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { toast } from 'sonner-native';
import ChatAttachSheet, { type ChatAttachOption } from '@/components/chat/ChatAttachSheet';
import { ChatContextBanner, ChatDisabledBanner, ChatProgressBanner, type ChatDisabledAction } from '@/components/chat/ChatComposerBanners';
import { ChatDraftInput, DraftLinkBanner, type TextSelection } from '@/components/chat/ChatDraftInput';
import ChatPendingAttachment from '@/components/chat/ChatPendingAttachment';
import { EmojiStickerKeyboard } from '@/components/chat/EmojiStickerKeyboard';
import VoiceNoteRecorder from '@/components/chat/VoiceNoteRecorder';
import GifPickerModal from '@/components/comments/GifPickerModal';
import VideoTrimModal from '@/components/media/VideoTrimModal';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import AnimatedActionButton from '@/components/ui/AnimatedActionButton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ChatAttachmentPicker } from '@/lib/hooks/useChatAttachment';
import type { PastedImage } from '@/lib/hooks/useImagePaste';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { MAX_CHAT_FILE_BYTES, maxVideoSecondsForLimit } from '@/lib/messaging/ChatAttachmentPolicy';
import { describeChatBusy, notifyBusy } from '@/lib/messaging/chatBusy';
import { useChatDraftValue, type ChatDraft } from '@/lib/messaging/ChatDraft';
import { gifAsSticker } from '@/lib/messaging/gifSticker';
import type { Sticker } from '@/lib/types/sticker';
import { deleteLastCharacter } from '@/lib/utils/deleteLastCharacter';

export type ChatComposerProps = {
    /** The text being typed. It stays outside React state, so a keystroke doesn't redraw the screen. */
    draft: ChatDraft;
    placeholder: string;
    /** Why this person can't write here (blocked, "Only admins can send messages"); null when they can. */
    disabledReason: string | null;
    disabledTone?: 'danger' | 'neutral';
    disabledAction?: ChatDisabledAction;
    /** From useChatAttachment. */
    attachment: ChatAttachmentPicker;
    /** From useChatSender. */
    uploadProgress: number | null;
    voiceNoteUpload: number | null;
    onCancelUpload: () => void;
    /** An attachment or an edit is being saved; the send button waits. */
    isSending: boolean;
    /** The message being answered: "yourself" or a name, and a short text of it. */
    replyTo: { name: string; preview: string } | null;
    onCancelReply: () => void;
    /** The message being edited, as it was. */
    editingText: string | null;
    onCancelEdit: () => void;
    onChangeText: (text: string) => void;
    onSelectionChange?: (selection: TextSelection) => void;
    /** Read the text from `draft` and the file from `attachment.pending`. Also called while busy or empty: check first. */
    onSend: () => void;
    onSendVoiceNote: (uri: string, durationSeconds: number) => void;
    onStickerSelect: (sticker: Sticker) => void;
    /** More choices in the attach sheet, after photo and document (Poll, Task). */
    attachOptions?: ChatAttachOption[];
    /** attachOptions is the whole list, with its own camera, photo and document choices. */
    hasOwnMediaOptions?: boolean;
    /** Shown right above the message box, e.g. the @name suggestions. */
    accessory?: ReactNode;
};

const ICON_BUTTON = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;

const readDraftHasText = (text: string): boolean => text.trim().length > 0;

/** The message box with everything around it: reply and edit banners, files, stickers, emoji and voice notes. */
export default function ChatComposer({
    draft, placeholder, disabledReason, disabledTone = 'danger', disabledAction, attachment, uploadProgress, voiceNoteUpload, onCancelUpload, isSending,
    replyTo, onCancelReply, editingText, onCancelEdit, onChangeText, onSelectionChange, onSend, onSendVoiceNote, onStickerSelect, attachOptions = [], hasOwnMediaOptions = false, accessory,
}: ChatComposerProps) {
    const { colors } = useAppTheme();
    const insets = useSafeAreaInsets();
    const hasDraftText = useChatDraftValue(draft, readDraftHasText);
    const isTyping = useKeyboardHeight() > 0;
    const [isPickerOpen, setIsPickerOpen] = useState(false);
    const [isGifPickerOpen, setIsGifPickerOpen] = useState(false);
    const [isAttachSheetOpen, setIsAttachSheetOpen] = useState(false);
    const [isRecordingVoice, setIsRecordingVoice] = useState(false);
    const { pending, trimCandidate, addPastedImage } = attachment;
    const isEditing = editingText !== null;
    const busyMessage = describeChatBusy({ uploadProgress, voiceNoteUpload, isPreparing: attachment.isPreparing, isSending });

    /** Runs the action, or says why it can't run while something is still uploading or sending. */
    const whenFree = (action: () => void): void => (busyMessage ? notifyBusy(busyMessage) : action());

    const handleSend = (): void => {
        // The keyboard stays, for the next message.
        if (!busyMessage && !isEditing && (draft.get().trim() || pending)) setIsPickerOpen(false);
        onSend();
    };

    const handleRecordVoice = (): void => whenFree(() => {
        if (isEditing) { notifyBusy('Finish or cancel editing your message first.'); return; }
        Keyboard.dismiss();
        setIsPickerOpen(false);
        setIsRecordingVoice(true);
    });

    const handleOpenPicker = (): void => {
        Keyboard.dismiss();
        setIsPickerOpen(true);
    };

    // Kept stable, so the message box doesn't redraw with the rest.
    const handleClosePicker = useCallback(() => setIsPickerOpen(false), []);
    const handlePasteImage = useCallback((image: PastedImage) => (busyMessage ? notifyBusy(busyMessage) : addPastedImage(image)), [addPastedImage, busyMessage]);

    const options: ChatAttachOption[] = hasOwnMediaOptions ? attachOptions : [
        { key: 'media', icon: 'image', label: 'Photo or video', description: 'Share photos or videos from your gallery', accessibilityLabel: 'Attach photo or video', color: '#10b981', background: '#dcfce7', onPress: () => void attachment.pickMedia() },
        { key: 'document', icon: 'file-text', label: 'Document', description: 'Share a PDF, Word or other file', accessibilityLabel: 'Attach document', color: '#3b82f6', background: '#eff6ff', onPress: () => void attachment.pickDocument() },
        ...attachOptions,
    ];

    return (
        <>
            {disabledReason !== null ? (
                <ChatDisabledBanner reason={disabledReason} tone={disabledTone} bottomInset={insets.bottom} action={disabledAction} />
            ) : (
                <>
                    {pending ? (
                        <ChatPendingAttachment
                            pending={pending}
                            uploadProgress={uploadProgress}
                            isSending={isSending}
                            onTrim={() => whenFree(attachment.trimPending)}
                            onRemove={() => attachment.clear()}
                            onCancelUpload={onCancelUpload}
                        />
                    ) : null}
                    {editingText !== null ? <ChatContextBanner icon="edit-2" title="Editing message" detail={editingText} cancelLabel="Cancel editing" onCancel={onCancelEdit} /> : null}
                    {replyTo ? <ChatContextBanner icon="corner-up-left" title={`Replying to ${replyTo.name}`} detail={replyTo.preview} cancelLabel="Cancel reply" onCancel={onCancelReply} /> : null}
                    <DraftLinkBanner draft={draft} />
                    {voiceNoteUpload !== null ? <ChatProgressBanner text={`Sending voice note… ${voiceNoteUpload}%`} /> : attachment.isPreparing ? <ChatProgressBanner text="Preparing file…" /> : null}
                    {accessory}

                    <View style={{
                        flexDirection: 'row',
                        alignItems: 'flex-end',
                        paddingHorizontal: 12,
                        paddingTop: 8,
                        paddingBottom: isTyping ? 8 : insets.bottom + 8,
                        backgroundColor: colors.surface,
                        borderTopWidth: 1,
                        borderTopColor: colors.border,
                        gap: 8,
                    }}>
                        {isRecordingVoice ? (
                            <View style={{ flex: 1 }}>
                                <VoiceNoteRecorder
                                    onCancel={() => setIsRecordingVoice(false)}
                                    onSend={(uri, seconds) => { setIsRecordingVoice(false); onSendVoiceNote(uri, seconds); }}
                                    onError={(message) => { setIsRecordingVoice(false); toast.error(message); }}
                                />
                            </View>
                        ) : (
                            <>
                                <View style={{
                                    flex: 1,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    backgroundColor: colors.elevated,
                                    borderRadius: 24,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    paddingVertical: Platform.OS === 'ios' ? 2 : 0,
                                    minHeight: 44,
                                    maxHeight: 120,
                                    shadowColor: '#000',
                                    shadowOffset: { width: 0, height: 1 },
                                    shadowOpacity: 0.04,
                                    shadowRadius: 3,
                                    elevation: 1,
                                }}>
                                    <TouchableOpacity onPress={handleOpenPicker} style={ICON_BUTTON} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Emojis and stickers">
                                        <Icon name="smile" size={22} color={isPickerOpen ? colors.accent : colors.icon} />
                                    </TouchableOpacity>
                                    <ChatDraftInput
                                        draft={draft}
                                        placeholder={placeholder}
                                        textColor={colors.text}
                                        placeholderColor={colors.mutedText}
                                        onChangeText={onChangeText}
                                        onFocus={handleClosePicker}
                                        onPasteImage={handlePasteImage}
                                        onSelectionChange={onSelectionChange}
                                        focusKey={editingText !== null ? `edit:${editingText}` : replyTo ? `reply:${replyTo.name}:${replyTo.preview}` : null}
                                    />
                                    <TouchableOpacity onPress={() => whenFree(() => setIsAttachSheetOpen(true))} accessibilityRole="button" accessibilityLabel="Attach" style={[ICON_BUTTON, { opacity: busyMessage ? 0.5 : 1 }]} activeOpacity={0.7}>
                                        <Icon name="paperclip" size={20} color={colors.icon} />
                                    </TouchableOpacity>
                                </View>

                                {hasDraftText || pending ? (
                                    <AnimatedActionButton
                                        feedback="message"
                                        accessibilityLabel="Send message"
                                        onPress={handleSend}
                                        style={{
                                            width: 44,
                                            height: 44,
                                            borderRadius: 22,
                                            backgroundColor: PROJECT_ACTION_GREEN,
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            shadowColor: PROJECT_ACTION_GREEN,
                                            shadowOffset: { width: 0, height: 3 },
                                            shadowOpacity: 0.35,
                                            shadowRadius: 6,
                                            elevation: 4,
                                        }}
                                    >
                                        {isSending ? <ActivityIndicator size="small" color="#ffffff" /> : <Icon name="send" size={18} color="#ffffff" style={{ marginLeft: 2 }} />}
                                    </AnimatedActionButton>
                                ) : (
                                    <TouchableOpacity
                                        accessibilityLabel="Record voice note"
                                        accessibilityRole="button"
                                        onPress={handleRecordVoice}
                                        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: PROJECT_ACTION_GREEN, alignItems: 'center', justifyContent: 'center', opacity: isEditing || busyMessage ? 0.5 : 1 }}
                                    >
                                        <Icon name="mic" size={20} color="#ffffff" />
                                    </TouchableOpacity>
                                )}
                            </>
                        )}
                    </View>
                </>
            )}

            <ChatAttachSheet visible={isAttachSheetOpen} options={options} onClose={() => setIsAttachSheetOpen(false)} />

            <EmojiStickerKeyboard
                visible={isPickerOpen}
                onClose={handleClosePicker}
                onEmojiSelect={(emoji) => draft.set((text) => text + emoji)}
                onStickerSelect={onStickerSelect}
                onOpenGifs={() => whenFree(() => setIsGifPickerOpen(true))}
                // The panel's draft row follows the text itself, so an emoji tap doesn't redraw the composer.
                draft={{ textSource: draft, placeholder, onSend: handleSend, canSend: (hasDraftText || pending !== null) && !isSending && disabledReason === null }}
                onBackspace={() => draft.set(deleteLastCharacter)}
            />

            <GifPickerModal
                visible={isGifPickerOpen}
                onClose={() => setIsGifPickerOpen(false)}
                onSelect={(gif) => { setIsGifPickerOpen(false); onStickerSelect(gifAsSticker(gif)); }}
            />

            {trimCandidate ? (
                <VideoTrimModal
                    source={{ uri: trimCandidate.uri, durationSeconds: trimCandidate.durationSeconds, fileSize: trimCandidate.fileSize }}
                    maxDurationSeconds={Math.min(Math.ceil(trimCandidate.durationSeconds), maxVideoSecondsForLimit(trimCandidate.durationSeconds, trimCandidate.fileSize))}
                    title={trimCandidate.fileSize > MAX_CHAT_FILE_BYTES ? 'Trim video to send (25 MB max)' : 'Trim video'}
                    requireCut
                    onCancel={attachment.cancelTrim}
                    onComplete={attachment.finishTrim}
                    onKeepFull={trimCandidate.fileSize <= MAX_CHAT_FILE_BYTES ? attachment.keepFullVideo : undefined}
                    onError={(message) => { attachment.cancelTrim(); toast.error(message); }}
                />
            ) : null}
        </>
    );
}
