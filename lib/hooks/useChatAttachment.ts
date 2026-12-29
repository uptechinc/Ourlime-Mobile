import { useCallback, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { toast } from 'sonner-native';
import type { TrimmedVideoResult, VideoTrimSource } from '@/components/media/VideoTrimModal';
import type { PastedImage } from '@/lib/hooks/useImagePaste';
import { MAX_CHAT_FILE_BYTES, checkChatAttachment, formatMegabytes, type ChatAttachmentKind } from '@/lib/messaging/ChatAttachmentPolicy';
import { prepareChatFile } from '@/lib/messaging/prepareChatFile';

/** A photo, video or file ready to send with the next message. */
export type PendingChatAttachment = { uri: string; fileName: string; mimeType: string; type: ChatAttachmentKind; sizeBytes: number; durationSeconds: number | null };
export type ChatTrimCandidate = VideoTrimSource & { fileName: string; mimeType: string };

export type PickedFile = { uri: string; fileName: string; mimeType?: string | null; sizeBytes?: number | null; durationSeconds?: number | null; kind: ChatAttachmentKind; skipTrim?: boolean };

export type ChatAttachmentPicker = {
  pending: PendingChatAttachment | null;
  isPreparing: boolean;
  /** The video open in the trimmer. */
  trimCandidate: ChatTrimCandidate | null;
  pickMedia: () => Promise<void>;
  pickDocument: () => Promise<void>;
  addPastedImage: (image: PastedImage) => void;
  /** A file picked elsewhere (camera, sound): checked and made ready like the others. */
  addFile: (file: PickedFile) => Promise<void>;
  /** Opens the trimmer again for the video waiting to be sent. */
  trimPending: () => void;
  finishTrim: (result: TrimmedVideoResult) => void;
  /** The trimmer's "keep it whole". */
  keepFullVideo: () => void;
  cancelTrim: () => void;
  /** Removes the waiting file; with a uri, only when it is still that one. */
  clear: (uri?: string) => void;
};

/** Picking a file for a chat message. `onRejected`: the file is too large or of a kind that can't be sent. */
export function useChatAttachment(onRejected: (title: string, message: string) => void): ChatAttachmentPicker {
  const [pending, setPending] = useState<PendingChatAttachment | null>(null);
  const [trimCandidate, setTrimCandidate] = useState<ChatTrimCandidate | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);

  /**
   * Checks a picked file before it's attached: allowed type and the 25 MB Storage limit. Photos are resized to
   * 1600px like the website; videos open the trimmer.
   */
  const stage = useCallback(async (picked: PickedFile) => {
    setIsPreparing(true);
    try {
      const { uri, fileName, mimeType, kind, sizeBytes } = await prepareChatFile(picked);

      // Every picked video opens the trimmer (keeping it whole is one tap); a trimmed or kept result skips this.
      const durationSeconds = picked.durationSeconds ?? 0;
      if (kind === 'video' && !picked.skipTrim && durationSeconds > 1) {
        setTrimCandidate({ uri, durationSeconds, fileSize: sizeBytes, fileName, mimeType });
        if (sizeBytes > MAX_CHAT_FILE_BYTES) toast(`This video is ${formatMegabytes(sizeBytes)}. Trim it to fit the 25 MB limit.`);
        return;
      }

      const check = checkChatAttachment(fileName, mimeType, sizeBytes);
      if (!check.ok) {
        onRejected(check.reason === 'size' ? 'File too large' : 'File type not supported', check.message);
        return;
      }
      setPending({ uri, fileName, mimeType, type: kind, sizeBytes, durationSeconds: picked.durationSeconds ?? null });
    } finally {
      setIsPreparing(false);
    }
  }, [onRejected]);

  const pickMedia = useCallback(async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.8 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const isVideo = asset.type === 'video' || (asset.mimeType?.startsWith('video/') ?? false);
    await stage({
      uri: asset.uri,
      fileName: asset.fileName ?? (isVideo ? `video_${Date.now()}.mp4` : `media_${Date.now()}.jpg`),
      mimeType: asset.mimeType,
      sizeBytes: asset.fileSize,
      durationSeconds: typeof asset.duration === 'number' ? asset.duration / 1000 : null,
      kind: isVideo ? 'video' : 'image',
    });
  }, [stage]);

  const pickDocument = useCallback(async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    await stage({ uri: asset.uri, fileName: asset.name, mimeType: asset.mimeType, sizeBytes: asset.size, kind: 'document' });
  }, [stage]);

  /** A picture pasted or picked from the keyboard: staged like a photo from the gallery, sent with Send. */
  const addPastedImage = useCallback((image: PastedImage) => {
    void stage({ uri: image.uri, fileName: image.fileName, mimeType: image.mimeType, sizeBytes: image.sizeBytes, kind: 'image' });
  }, [stage]);

  const trimPending = useCallback(() => {
    if (!pending) return;
    const durationSeconds = pending.durationSeconds ?? 0;
    if (durationSeconds <= 1) { toast('This video is too short to trim.'); return; }
    setTrimCandidate({ uri: pending.uri, durationSeconds, fileSize: pending.sizeBytes, fileName: pending.fileName, mimeType: pending.mimeType });
  }, [pending]);

  const finishTrim = useCallback((result: TrimmedVideoResult) => {
    setTrimCandidate(null);
    if (!trimCandidate) return;
    void stage({ uri: result.uri, fileName: trimCandidate.fileName.replace(/\.[^.]+$/, '') + '.mp4', mimeType: 'video/mp4', sizeBytes: result.fileSize, durationSeconds: result.durationSeconds, kind: 'video', skipTrim: true });
  }, [stage, trimCandidate]);

  // Confirmed without moving the handles: send the original video as it is.
  const keepFullVideo = useCallback(() => {
    setTrimCandidate(null);
    if (!trimCandidate) return;
    void stage({ uri: trimCandidate.uri, fileName: trimCandidate.fileName, mimeType: trimCandidate.mimeType, sizeBytes: trimCandidate.fileSize, durationSeconds: trimCandidate.durationSeconds, kind: 'video', skipTrim: true });
  }, [stage, trimCandidate]);

  return {
    pending,
    isPreparing,
    trimCandidate,
    pickMedia,
    pickDocument,
    addPastedImage,
    addFile: stage,
    trimPending,
    finishTrim,
    keepFullVideo,
    cancelTrim: useCallback(() => setTrimCandidate(null), []),
    clear: useCallback((uri?: string) => setPending((current) => (uri === undefined || current?.uri === uri ? null : current)), []),
  };
}
