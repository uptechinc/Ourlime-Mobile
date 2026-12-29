import { CHAT_IMAGE_MAX_DIMENSION, readFileSize, resolveChatMimeType, type ChatAttachmentKind } from '@/lib/messaging/ChatAttachmentPolicy';

type PickedPhoto = { uri: string; fileName: string; mimeType?: string | null; sizeBytes?: number | null; kind: ChatAttachmentKind };
export type PreparedChatFile = { uri: string; fileName: string; mimeType: string; kind: ChatAttachmentKind; sizeBytes: number };

/** What a picked file is, and for a photo a copy at most 1600px wide, like the website sends. */
export async function prepareChatFile(picked: PickedPhoto): Promise<PreparedChatFile> {
  const { uri, fileName } = picked;
  const mimeType = resolveChatMimeType(fileName, picked.mimeType, picked.kind);
  const kind: ChatAttachmentKind = mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('video/') ? 'video' : 'document';
  if (kind === 'image' && !/gif|svg/i.test(mimeType)) {
    try {
      const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
      const resized = await manipulateAsync(uri, [{ resize: { width: CHAT_IMAGE_MAX_DIMENSION } }], { compress: 0.82, format: SaveFormat.JPEG });
      return { uri: resized.uri, fileName: `${fileName.replace(/\.[^.]+$/, '')}.jpg`, mimeType: 'image/jpeg', kind, sizeBytes: await readFileSize(resized.uri) };
    } catch (error: unknown) {
      console.warn('[prepareChatFile] Error: photo not resized, sending the original', error instanceof Error ? error.message : String(error));
    }
  }
  return { uri, fileName, mimeType, kind, sizeBytes: await readFileSize(uri, picked.sizeBytes) };
}
