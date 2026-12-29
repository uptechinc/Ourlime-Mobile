import { toast } from 'sonner-native';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';

type ChatBusyState = { uploadProgress: number | null; voiceNoteUpload: number | null; isPreparing: boolean; isSending: boolean };

/** Why nothing else can be sent right now, or null when it can. */
export function describeChatBusy({ uploadProgress, voiceNoteUpload, isPreparing, isSending }: ChatBusyState): string | null {
  if (uploadProgress !== null) return `Your file is still uploading (${uploadProgress}%). Please wait or tap ✕ to cancel.`;
  if (voiceNoteUpload !== null) return 'Your voice note is still sending…';
  if (isPreparing) return 'Still preparing your file…';
  return isSending ? 'Still sending your message…' : null;
}

/** Tells the user why a tap did nothing while something is still uploading or sending (instead of a silent no-op). */
export function notifyBusy(message: string): void {
  toast(message, { id: 'chat-busy' });
  void interactionFeedbackService.play('warning');
}

/** The chat was left while a file was uploading. */
export const UPLOAD_KEPT_TEXT = 'Not sent yet. Open the chat to try again.';
