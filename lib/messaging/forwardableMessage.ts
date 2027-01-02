import type { FullMessage } from '@/lib/messaging/MessagingService';
import type { GroupMessage } from '@/lib/types/groupChat';

/** The content of a 1:1 message in the shape the forward sheet sends, for 1:1 and group chats alike. */
export function toForwardable(message: FullMessage, id: string): GroupMessage {
    // Saved messages keep sticker and voice note fields flat (stickerUrl, audioUrl); unsaved ones may still have them nested.
    const sticker = message.stickerData ?? message;
    const voiceNote = message.voiceNoteData ?? message;
    return {
        id,
        senderId: message.senderId,
        senderName: '',
        senderImage: '',
        message: message.message ?? '',
        type: sticker.stickerUrl ? 'sticker' : voiceNote.audioUrl ? 'voiceNote' : message.location ? 'location' : message.contact ? 'contact' : 'text',
        timestamp: message.timestamp.seconds * 1000,
        ...(message.attachment ? { attachment: message.attachment } : {}),
        ...(sticker.stickerUrl ? { stickerId: sticker.stickerId, stickerUrl: sticker.stickerUrl, packId: sticker.packId, stickerWidth: sticker.stickerWidth, stickerHeight: sticker.stickerHeight } : {}),
        ...(voiceNote.audioUrl ? { audioUrl: voiceNote.audioUrl, audioDuration: voiceNote.audioDuration } : {}),
        ...(message.location ? { location: message.location } : {}),
        ...(message.contact ? { contact: message.contact } : {}),
        ...(message.albumId ? { albumId: message.albumId } : {}),
    };
}
