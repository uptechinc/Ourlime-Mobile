import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatUploadCancelledError, messagingService, type Attachment, type VoiceNoteData } from '@/lib/messaging/MessagingService';

/** A file still on the phone; it is uploaded before its message is saved. */
export type ChatLocalFile =
  | { kind: 'attachment'; uri: string; fileName: string; mimeType: string }
  | { kind: 'voiceNote'; uri: string; durationSeconds: number };

type UploadedContent = { attachment?: Attachment; voiceNoteData?: VoiceNoteData };
type SendableMessage = { id?: string; localState?: 'pending' | 'failed' };

/** How one chat saves a message. Keep it stable (useMemo). */
export type ChatSendTarget<TMessage extends SendableMessage, TContent extends UploadedContent> = {
  /** Uploads go to this person's own folder. */
  senderId: string;
  /** The copy shown at once, with the id it will be saved under. */
  createPending: (content: TContent) => TMessage & { id: string };
  /** The failed message, ready to go again under the same id (with a fresh time when the old one is no longer accepted). */
  renew: (message: TMessage, content: TContent) => TMessage & { id: string };
  /** Saves it; resolves to the copy to show instead. */
  save: (pending: TMessage & { id: string }, content: TContent) => Promise<TMessage>;
};

type OutgoingSend<TMessage extends SendableMessage, TContent extends UploadedContent> = {
  target: ChatSendTarget<TMessage, TContent>;
  content: TContent;
  localFile?: ChatLocalFile;
};

/** Where messages wait until they are sent, also after leaving the chat. Keep it stable (useMemo). */
export type ChatOutbox<TMessage extends SendableMessage, TContent extends UploadedContent> = {
  keep: (message: TMessage & { id: string }, content: TContent, localFile: ChatLocalFile | undefined) => void;
  drop: (messageId: string) => void;
  find: (messageId: string) => { content: TContent; localFile?: ChatLocalFile } | undefined;
};

type ChatSenderOptions<TMessage extends SendableMessage, TContent extends UploadedContent> = {
  target: ChatSendTarget<TMessage, TContent>;
  addMessage: (message: TMessage) => void;
  removeMessage: (messageId: string) => void;
  /** Without it, a message that was not sent is gone when the chat is closed. */
  outbox?: ChatOutbox<TMessage, TContent>;
};

export type ChatSender<TMessage, TContent> = {
  /** 0-100 while a photo, video or file uploads, otherwise null. */
  uploadProgress: number | null;
  /** 0-100 while a voice note uploads, otherwise null. */
  voiceNoteUpload: number | null;
  /**
   * Shows the message at once with the sending clock, uploads its file, then saves it. Rejects when it could not be
   * saved: the bubble stays with "Not sent. Tap to retry" (a cancelled upload takes it off the screen instead).
   * `preview`: what to show while a local file uploads. `pending`: the copy already on screen, such as an album's next photo.
   */
  send: (content: TContent, options?: { localFile?: ChatLocalFile; preview?: TContent; pending?: TMessage & { id: string } }) => Promise<TMessage>;
  /** Whether trying this message again means uploading a file. */
  needsUpload: (messageId: string) => boolean;
  /** Sends a failed message again under the same id, so it can't be saved twice. Null when there is nothing to send. */
  retry: (message: TMessage, messageId: string) => Promise<TMessage> | null;
  cancelUpload: () => void;
  /** Takes a message that was not sent away for good. */
  discard: (messageId: string) => void;
};

/** Sending for a chat, the same for 1:1 chats and community chats. */
export function useChatSender<TMessage extends SendableMessage, TContent extends UploadedContent>({ target, addMessage, removeMessage, outbox }: ChatSenderOptions<TMessage, TContent>): ChatSender<TMessage, TContent> {
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [voiceNoteUpload, setVoiceNoteUpload] = useState<number | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  /** What each message that failed still needs before it can be saved. */
  const failedSendsRef = useRef(new Map<string, OutgoingSend<TMessage, TContent>>());

  const isLeavingRef = useRef(false);

  // Leaving the chat cancels an upload in progress.
  useEffect(() => {
    isLeavingRef.current = false;
    return () => {
      isLeavingRef.current = true;
      uploadAbortRef.current?.abort();
    };
  }, []);

  const upload = useCallback(async (content: TContent, localFile: ChatLocalFile | undefined, senderId: string): Promise<TContent> => {
    if (localFile?.kind === 'attachment') {
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      setUploadProgress(0);
      try {
        const attachment = await messagingService.uploadFile(localFile.uri, localFile.fileName, localFile.mimeType, senderId, { signal: controller.signal, onProgress: setUploadProgress });
        return { ...content, attachment };
      } finally {
        uploadAbortRef.current = null;
        setUploadProgress(null);
      }
    }
    if (localFile?.kind === 'voiceNote') {
      setVoiceNoteUpload(0);
      try {
        const voiceNoteData = await messagingService.uploadVoiceNote(localFile.uri, senderId, localFile.durationSeconds, { onProgress: setVoiceNoteUpload });
        return { ...content, voiceNoteData };
      } finally {
        setVoiceNoteUpload(null);
      }
    }
    return content;
  }, []);

  const deliver = useCallback(async (pending: TMessage & { id: string }, outgoing: OutgoingSend<TMessage, TContent>): Promise<TMessage> => {
    try {
      const content = await upload(outgoing.content, outgoing.localFile, outgoing.target.senderId);
      const sent = await outgoing.target.save(pending, content);
      failedSendsRef.current.delete(pending.id);
      outbox?.drop(pending.id);
      addMessage(sent);
      return sent;
    } catch (error: unknown) {
      // An upload stopped by leaving the chat was not cancelled by the person: with an outbox it waits there.
      if (error instanceof ChatUploadCancelledError && !(outbox && isLeavingRef.current)) {
        failedSendsRef.current.delete(pending.id);
        outbox?.drop(pending.id);
        removeMessage(pending.id);
      } else {
        failedSendsRef.current.set(pending.id, outgoing);
        outbox?.keep({ ...pending, localState: 'failed' }, outgoing.content, outgoing.localFile);
        addMessage({ ...pending, localState: 'failed' });
        if (error instanceof ChatUploadCancelledError) throw new ChatUploadCancelledError(true);
      }
      throw error;
    }
  }, [addMessage, outbox, removeMessage, upload]);

  const discard = useCallback((messageId: string): void => {
    failedSendsRef.current.delete(messageId);
    outbox?.drop(messageId);
    removeMessage(messageId);
  }, [outbox, removeMessage]);

  return {
    uploadProgress,
    voiceNoteUpload,
    send: useCallback((content, options = {}) => {
      const pending = options.pending ?? target.createPending(options.preview ?? content);
      outbox?.keep(pending, content, options.localFile);
      addMessage(pending);
      return deliver(pending, { target, content, localFile: options.localFile });
    }, [addMessage, deliver, outbox, target]),
    needsUpload: useCallback((messageId) => Boolean((failedSendsRef.current.get(messageId) ?? outbox?.find(messageId))?.localFile), [outbox]),
    retry: useCallback((message, messageId) => {
      const kept = outbox?.find(messageId);
      const outgoing = failedSendsRef.current.get(messageId) ?? (kept ? { target, content: kept.content, localFile: kept.localFile } : undefined);
      if (!outgoing) { removeMessage(messageId); return null; }
      const pending = outgoing.target.renew(message, outgoing.content);
      outbox?.keep(pending, outgoing.content, outgoing.localFile);
      addMessage(pending);
      return deliver(pending, outgoing);
    }, [addMessage, deliver, outbox, removeMessage, target]),
    cancelUpload: useCallback(() => uploadAbortRef.current?.abort(), []),
    discard,
  };
}
