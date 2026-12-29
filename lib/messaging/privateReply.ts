import type { QuotedGroup } from '@/lib/messaging/directMessages';

export type PrivateReplyQuote = {
  userId: string;
  messageId: string;
  text: string;
  timestamp: number;
  group: Required<QuotedGroup>;
};

let waiting: PrivateReplyQuote | null = null;

/** "Reply privately" in a group: the 1:1 chat with that person takes the quote when it opens (takePrivateReply). */
export function startPrivateReply(quote: PrivateReplyQuote): void {
  waiting = quote;
}

/** The group message to quote in the 1:1 chat with this person, once. */
export function takePrivateReply(userId: string): PrivateReplyQuote | null {
  if (waiting?.userId !== userId) return null;
  const quote = waiting;
  waiting = null;
  return quote;
}
