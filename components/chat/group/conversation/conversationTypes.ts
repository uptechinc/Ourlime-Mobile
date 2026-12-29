import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { Attachment } from '@/lib/messaging/MessagingService';

/** Names, photos and colours by user id. */
export type ConversationPerson = { name: string; image: string; colorIndex: number };
export type ConversationPeople = ReadonlyMap<string, ConversationPerson>;

/** What this person may do in the chat. */
export type ConversationRights = { isAdmin: boolean; canSend: boolean; canPin: boolean };

/** What a message row can ask for. The object never changes, so rows redraw only for their own message. */
export type ConversationHandlers = {
  reply: (message: GroupTimelineMessage) => void;
  react: (message: GroupTimelineMessage, emoji: string) => void;
  forward: (message: GroupTimelineMessage) => void;
  toggleStar: (message: GroupTimelineMessage) => void;
  edit: (message: GroupTimelineMessage) => void;
  report: (message: GroupTimelineMessage) => void;
  remove: (message: GroupTimelineMessage, forEveryone: boolean) => void;
  retry: (message: GroupTimelineMessage) => void;
  /** Drops a message that was not sent. */
  discard: (message: GroupTimelineMessage) => void;
  togglePin: (message: GroupTimelineMessage) => void;
  showReaders: (message: GroupTimelineMessage) => void;
  makeTask: (message: GroupTimelineMessage) => void;
  vote: (message: GroupTimelineMessage, optionIds: string[]) => void;
  showVotes: (message: GroupTimelineMessage) => void;
  closePoll: (message: GroupTimelineMessage) => void;
  goToMessage: (messageId: string) => void;
  openImage: (url: string) => void;
  openVideo: (attachment: Attachment) => void;
  openDocument: (attachment: Attachment) => void;
};

/** One window at a time opens over the conversation. */
export type ConversationDialog =
  | { kind: 'forward'; message: GroupTimelineMessage }
  | { kind: 'report' | 'readers' | 'votes'; message: GroupTimelineMessage }
  | { kind: 'task'; message: GroupTimelineMessage | null }
  | { kind: 'poll' }
  | { kind: 'image'; url: string }
  | { kind: 'video'; attachment: Attachment }
  | { kind: 'document'; attachment: Attachment };
