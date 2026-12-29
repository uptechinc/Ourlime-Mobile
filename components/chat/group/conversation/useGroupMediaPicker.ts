import { useEffect, useRef, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { toast } from 'sonner-native';
import type { ChatAttachmentPicker, PickedFile } from '@/lib/hooks/useChatAttachment';
import { checkChatAttachment } from '@/lib/messaging/ChatAttachmentPolicy';
import { prepareChatFile, type PreparedChatFile } from '@/lib/messaging/prepareChatFile';
import { GROUP_CHAT_LIMITS } from '@/lib/types/groupChat';

export type GroupMediaPicker = {
  /** Several photos and videos, ready to be looked at before they are sent. Empty for none. */
  album: PreparedChatFile[];
  isPreparingAlbum: boolean;
  removeFromAlbum: (uri: string) => void;
  /** Also stops photos that are still being made ready. */
  clearAlbum: () => void;
  takePhoto: () => Promise<void>;
  pickMedia: () => Promise<void>;
  pickAudio: () => Promise<void>;
};

function toPickedFile(asset: ImagePicker.ImagePickerAsset, index = 0): PickedFile {
  const isVideo = asset.type === 'video' || (asset.mimeType?.startsWith('video/') ?? false);
  return {
    uri: asset.uri,
    fileName: asset.fileName ?? `${isVideo ? 'video' : 'photo'}_${Date.now()}_${index}.${isVideo ? 'mp4' : 'jpg'}`,
    mimeType: asset.mimeType,
    sizeBytes: asset.fileSize,
    durationSeconds: typeof asset.duration === 'number' ? asset.duration / 1000 : null,
    kind: isVideo ? 'video' : 'image',
  };
}

/** Camera, several photos at once, and sound files. One file goes to the message box (`attachment`), more become an album. */
export function useGroupMediaPicker(attachment: ChatAttachmentPicker, albumLimit: number = GROUP_CHAT_LIMITS.albumItems): GroupMediaPicker {
  const [album, setAlbum] = useState<PreparedChatFile[]>([]);
  const [isPreparingAlbum, setIsPreparingAlbum] = useState(false);
  /** Goes up when the album is closed or the chat is left; an older preparation then stops. */
  const runRef = useRef(0);
  useEffect(() => () => { runRef.current += 1; }, []);

  const prepareAlbum = async (assets: ImagePicker.ImagePickerAsset[]): Promise<void> => {
    runRef.current += 1;
    const run = runRef.current;
    setIsPreparingAlbum(true);
    try {
      const ready: PreparedChatFile[] = [];
      // One at a time: thirty photos at once is more than a phone's memory allows.
      for (const [index, asset] of assets.entries()) {
        const file = await prepareChatFile(toPickedFile(asset, index));
        if (run !== runRef.current) return;
        if (checkChatAttachment(file.fileName, file.mimeType, file.sizeBytes).ok) ready.push(file);
      }
      const left = assets.length - ready.length;
      if (left > 0) toast.warning(`${left === 1 ? '1 file was' : `${left} files were`} left out. Files can be up to 25 MB; send a long video alone to trim it.`);
      setAlbum(ready);
    } catch (error: unknown) {
      if (run !== runRef.current) return;
      console.error('[useGroupMediaPicker.prepareAlbum] Error:', error);
      toast.error('The photos could not be read. Choose them again.');
    } finally {
      if (run === runRef.current) setIsPreparingAlbum(false);
    }
  };

  /** Runs a picker and says so when the phone could not open it. */
  const run = async (name: string, action: () => Promise<void>): Promise<void> => {
    try {
      await action();
    } catch (error: unknown) {
      console.error(`[useGroupMediaPicker.${name}] Error:`, error);
      toast.error('That could not be opened. Try again.');
    }
  };

  return {
    album,
    isPreparingAlbum,
    removeFromAlbum: (uri) => setAlbum((current) => current.filter((file) => file.uri !== uri)),
    clearAlbum: () => {
      runRef.current += 1;
      setIsPreparingAlbum(false);
      setAlbum([]);
    },
    takePhoto: () => run('takePhoto', async () => {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) { toast.error('Allow camera access in your phone settings to take a photo.'); return; }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled && result.assets[0]) await attachment.addFile(toPickedFile(result.assets[0]));
    }),
    pickMedia: () => run('pickMedia', async () => {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.8, allowsMultipleSelection: true, selectionLimit: albumLimit, orderedSelection: true });
      if (result.canceled) return;
      if (result.assets.length === 1) await attachment.addFile(toPickedFile(result.assets[0]));
      else if (result.assets.length > 1) await prepareAlbum(result.assets.slice(0, albumLimit));
    }),
    pickAudio: () => run('pickAudio', async () => {
      const result = await DocumentPicker.getDocumentAsync({ type: 'audio/*', copyToCacheDirectory: true });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      await attachment.addFile({ uri: asset.uri, fileName: asset.name, mimeType: asset.mimeType, sizeBytes: asset.size, kind: 'document' });
    }),
  };
}
