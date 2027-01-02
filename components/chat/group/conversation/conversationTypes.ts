import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { Attachment } from '@/lib/messaging/MessagingService';
import type { GroupEventResponse } from '@/lib/types/groupChat';

/** Names, photos and colours by user id. */
/** tag: what they do in the group, or ''. */
export type ConversationPerson = { name: string; image: string; colorIndex: number; tag: string };
export type ConversationPeople = ReadonlyMap<string, ConversationPerson>;

/** What this person may do in the chat. */
export type ConversationRights = {
  isAdmin: boolean;
  canSend: boolean;
  canPin: boolean;
  /** False where only admins are listed: then who read, voted or reacted is not named either. */
  canSeePeople: boolean;
  /** Announcements: anyone may answer below one, apart from the chat. */
  hasReplies: boolean;
  /** The people this person may write to alone. */
  friendIds: ReadonlySet<string>;
};

/** What a message row can ask for. The object never changes, so rows redraw only for their own message. */
export type ConversationHandlers = {
  reply: (message: GroupTimelineMessage) => void;
  react: (message: GroupTimelineMessage, emoji: string) => void;
  replyPrivately: (message: GroupTimelineMessage) => void;
  showReactions: (message: GroupTimelineMessage) => void;
  /** An album is forwarded, starred, chosen and deleted as one. */
  forward: (messages: GroupTimelineMessage[]) => void;
  toggleStar: (messages: GroupTimelineMessage[]) => void;
  select: (messages: GroupTimelineMessage[]) => void;
  edit: (message: GroupTimelineMessage) => void;
  report: (message: GroupTimelineMessage) => void;
  remove: (messages: GroupTimelineMessage[], forEveryone: boolean) => void;
  retry: (message: GroupTimelineMessage) => void;
  /** Drops a message that was not sent. */
  discard: (message: GroupTimelineMessage) => void;
  togglePin: (message: GroupTimelineMessage) => void;
  showReaders: (message: GroupTimelineMessage) => void;
  makeTask: (message: GroupTimelineMessage) => void;
  vote: (message: GroupTimelineMessage, optionIds: string[]) => void;
  showVotes: (message: GroupTimelineMessage) => void;
  closePoll: (message: GroupTimelineMessage) => void;
  addPollOption: (message: GroupTimelineMessage) => void;
  respond: (message: GroupTimelineMessage, response: GroupEventResponse) => void;
  showResponses: (message: GroupTimelineMessage) => void;
  editEvent: (message: GroupTimelineMessage) => void;
  cancelEvent: (message: GroupTimelineMessage) => void;
  showReplies: (message: GroupTimelineMessage) => void;
  openAlbum: (messages: GroupTimelineMessage[], index: number) => void;
  goToMessage: (messageId: string) => void;
  openImage: (url: string) => void;
  openVideo: (attachment: Attachment) => void;
  openDocument: (attachment: Attachment) => void;
};

/** One window at a time opens over the conversation. */
export type ConversationDialog =
  | { kind: 'forward'; messages: GroupTimelineMessage[] }
  | { kind: 'delete'; messages: GroupTimelineMessage[] }
  | { kind: 'report' | 'readers' | 'votes' | 'reactions' | 'responses' | 'replies' | 'pin' | 'pollOption' | 'cancelEvent'; message: GroupTimelineMessage }
  /** message: the event being changed; null for a new one. */
  | { kind: 'event'; message: GroupTimelineMessage | null }
  | { kind: 'album'; messages: GroupTimelineMessage[]; index: number }
  | { kind: 'location' }
  | { kind: 'contact' }
  | { kind: 'groups' }
  | { kind: 'call' }
  | { kind: 'task'; message: GroupTimelineMessage | null }
  | { kind: 'poll' }
  | { kind: 'image'; url: string }
  | { kind: 'video'; attachment: Attachment }
  | { kind: 'document'; attachment: Attachment };
