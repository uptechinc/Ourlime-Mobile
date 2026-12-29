import { format } from 'date-fns';
import type { GroupMessage } from '../types/groupChat';

const formatCount = (count: number, one: string): string => `${count.toLocaleString()} ${count === 1 ? one : `${one}s`}`;
const TIME_FORMAT = 'd MMM yyyy, h:mm a';

/** What a message says, in words. Newer kinds of messages always save a readable text of their own. */
function bodyOf(message: GroupMessage): string {
  if (message.isDeletedForEveryone) return 'This message was deleted';
  const parts = [
    message.replyTo ? `(reply to ${message.replyTo.originalSenderName || 'someone'})` : '',
    message.type === 'sticker' ? 'Sticker' : message.type === 'voiceNote' ? 'Voice message' : '',
    message.poll ? [`Poll: ${message.poll.question}`, ...message.poll.options.map((option) => `  - ${option.text} (${formatCount(message.poll?.votes[option.id]?.length ?? 0, 'vote')})`)].join('\n') : message.message,
    message.attachment ? `(file: ${message.attachment.fileName})` : '',
    message.isEdited ? '(edited)' : '',
  ];
  return parts.filter(Boolean).join(' ');
}

/** The chat as plain text, oldest message first: the date, who wrote it, and what they wrote. */
export function chatAsText(name: string, messages: GroupMessage[], exportedAt: number): string {
  const lines = messages.map((message) => {
    const time = `[${format(message.timestamp, TIME_FORMAT)}]`;
    return message.type === 'system' ? `${time} ${message.message}` : `${time} ${message.senderName || 'Member'}: ${bodyOf(message)}`;
  });
  return [name, `Exported ${format(exportedAt, TIME_FORMAT)} · ${formatCount(messages.length, 'message')}`, '', ...lines, ''].join('\r\n');
}

/** A file name every system accepts. */
export const exportFileName = (name: string): string => `Chat - ${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'group'}.txt`;
