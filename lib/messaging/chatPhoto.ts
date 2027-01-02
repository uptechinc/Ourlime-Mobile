import type { Attachment, FullMessage } from '@/lib/messaging/MessagingService';

/** A picture opened over the whole screen. */
export type ChatPhoto = { url: string; fileName: string; fileType: string };

const TYPE_OF_ENDING: { [ending: string]: string } = { gif: 'image/gif', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', heic: 'image/heic' };

/** A sticker or a GIF has only an address; its name and type come from that. */
export function toChatPhoto(url: string, attachment?: Pick<Attachment, 'fileName' | 'fileType'>): ChatPhoto {
    if (attachment) return { url, fileName: attachment.fileName, fileType: attachment.fileType };
    const name = url.split(/[?#]/)[0].split('/').at(-1) ?? '';
    const ending = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase() ?? '';
    return TYPE_OF_ENDING[ending] ? { url, fileName: name, fileType: TYPE_OF_ENDING[ending] } : { url, fileName: 'photo.jpg', fileType: 'image/jpeg' };
}

/** The opened picture with the name and type it was sent with. */
export const findChatPhoto = (url: string, messages: readonly Pick<FullMessage, 'attachment'>[]): ChatPhoto => toChatPhoto(url, messages.find((message) => message.attachment?.url === url)?.attachment);
