/**
 * Community chats: many chats inside one Community (like a WhatsApp Community). One contract for the website, the app and the
 * server (functions/src/groupChats). Copies: functions/src/web/shared/types/groupChat.ts and Ourlime-Mobile/lib/types/groupChat.ts.
 * Keep the three files identical. No imports, so every runtime can compile it.
 *
 * Clients never write these documents. They listen to them (firestore.rules allow members to read) and change them with one
 * request: the manageGroupChats Cloud Function in the app, POST /api/group-chats on the website.
 */

export type GroupChatKind = 'announcements' | 'general' | 'group';
/** open: any Community member joins at once. request: a chat admin approves. hidden: only its members and Community staff see it. */
export type GroupChatVisibility = 'open' | 'request' | 'hidden';
export type GroupChatWho = 'all' | 'admins';
export type GroupChatRole = 'admin' | 'member';

export type GroupChatLastMessage = {
  id: string;
  senderId: string;
  senderName: string;
  preview: string;
  type: GroupMessageType;
};

/** groupChats/{chatId}. Times are Firestore timestamps in documents and milliseconds in server answers. */
export type GroupChat = {
  id: string;
  communityId: string;
  communityTitle: string;
  communityImageUrl: string;
  kind: GroupChatKind;
  name: string;
  description: string;
  imageUrl: string;
  visibility: GroupChatVisibility;
  /**
   * A group for the whole Community: everyone in it is added, and so is whoever joins later, except people who left the group
   * or were taken out. Always open. Missing on groups made before this existed, and always false on Announcements and General.
   */
  isForEveryone: boolean;
  /** Who may send messages, change the name/photo/pins, and add people. */
  whoCanSend: GroupChatWho;
  whoCanEdit: GroupChatWho;
  whoCanAdd: GroupChatWho;
  memberCount: number;
  pinnedMessageIds: string[];
  lastMessage: GroupChatLastMessage | null;
  lastActivityAt: number;
  createdBy: string;
  createdAt: number;
};

/** groupChats/{chatId}/members/{userId}. Written by the server only; its existence is what the rules check. */
export type GroupChatMember = {
  userId: string;
  name: string;
  userName: string;
  profileImage: string;
  role: GroupChatRole;
  joinedAt: number;
  /** Everything up to this time was read; "Read by" and the ticks come from it. */
  lastReadAt: number;
};

export type GroupMessageType = 'text' | 'sticker' | 'voiceNote' | 'poll' | 'system' | 'task';
export type GroupMessageAttachment = { url: string; fileName: string; fileType: string; fileSize: number };
/** isImported: the quoted message came from an import, so its sender did not write it here. */
export type GroupMessageReply = { messageId: string; originalMessage: string; originalSenderId: string; originalSenderName: string; isImported?: boolean };
export type GroupPollOption = { id: string; text: string };
/** votes: option id to the voters' user ids. */
export type GroupPoll = { question: string; options: GroupPollOption[]; allowMultiple: boolean; votes: { [optionId: string]: string[] }; closed: boolean };
export type GroupTaskLink = {
  projectId: string;
  taskId: string;
  title: string;
  /** As they were when the task was shared, for the card. Left out when unknown. */
  projectName?: string;
  assigneeName?: string;
  /** yyyy-mm-dd */
  dueDate?: string;
};

/** groupChats/{chatId}/messages/{messageId}. Field names match 1:1 messages where the meaning is the same. */
export type GroupMessage = {
  id: string;
  senderId: string;
  senderName: string;
  senderImage: string;
  message: string;
  type: GroupMessageType;
  timestamp: number;
  replyTo?: GroupMessageReply;
  attachment?: GroupMessageAttachment;
  stickerId?: string;
  stickerUrl?: string;
  packId?: string;
  stickerWidth?: number;
  stickerHeight?: number;
  audioUrl?: string;
  audioDuration?: number;
  poll?: GroupPoll;
  task?: GroupTaskLink;
  mentions?: string[];
  mentionsAll?: boolean;
  isForwarded?: boolean;
  isEdited?: boolean;
  isDeletedForEveryone?: boolean;
  /** Who removed it, when that was a chat admin and not the sender. */
  deletedBy?: string;
  /** People who hid it from their own view. */
  deletedFor?: string[];
  reactions?: { [emoji: string]: string[] };
  /** Imported from a WhatsApp export by this person; senderId is then '' unless the sender was matched to a member. */
  importedBy?: string;
};

/** users/{userId}/groupChatSummaries/{chatId}: one row of the person's chat list. */
export type GroupChatSummary = {
  chatId: string;
  communityId: string;
  communityTitle: string;
  communityImageUrl: string;
  kind: GroupChatKind;
  name: string;
  imageUrl: string;
  role: GroupChatRole;
  unreadCount: number;
  /** Unread messages that mention this person or everyone; these notify even when muted for replies and @name. */
  mentionCount: number;
  lastMessagePreview: string;
  lastMessageSenderId: string;
  lastMessageSenderName: string;
  lastMessageType: GroupMessageType | '';
  lastActivityAt: number;
  lastReadAt: number;
  /** Messages up to this time are hidden for this person ("Clear chat"). 0 when never cleared. */
  clearedAt: number;
  isPinned: boolean;
  isArchived: boolean;
  /** Milliseconds; Number.MAX_SAFE_INTEGER means always. 0 means not muted. */
  mutedUntil: number;
  /** The person turned the whole Community's notifications off, as of the newest message. For alerts only; the chat's own mute is mutedUntil. */
  isCommunityMuted?: boolean;
};

export type GroupChatRequest = { userId: string; name: string; userName: string; profileImage: string; requestedAt: number };

/** A chat in the Community home: the chat, and what the viewer may do with it. */
export type GroupChatListItem = GroupChat & { isMember: boolean; viewerRole: GroupChatRole | 'none'; hasRequested: boolean; pendingRequests: number };

export type GroupChatHome = {
  communityId: string;
  title: string;
  imageUrl: string;
  memberCount: number;
  viewerIsMember: boolean;
  canCreate: boolean;
  /** Community owner and admins: manage every chat, invite links and importing. */
  canManage: boolean;
  chats: GroupChatListItem[];
};

export type GroupChatInvite = { token: string; path: string; createdAt: number };
export type GroupChatInvitePreview = { communityId: string; title: string; imageUrl: string; memberCount: number; chatId: string; chatName: string; alreadyMember: boolean };
export type GroupChatPerson = { userId: string; name: string; userName: string; profileImage: string };
/**
 * Why someone could not be added. unavailable covers everything the adder must not learn: a block, an age, a suspended or
 * missing account. limit: the adder brought too many people who are not friends into Communities this hour.
 */
export type GroupChatAddSkip = { userId: string; reason: 'banned' | 'unavailable' | 'full' | 'limit' };

export type GroupMessageDraft = {
  message: string;
  replyTo?: GroupMessageReply;
  attachment?: GroupMessageAttachment;
  sticker?: { stickerId: string; stickerUrl: string; packId: string; stickerWidth: number; stickerHeight: number };
  voiceNote?: { audioUrl: string; audioDuration: number };
  poll?: { question: string; options: string[]; allowMultiple: boolean };
  task?: GroupTaskLink;
  mentions?: string[];
  mentionsAll?: boolean;
  isForwarded?: boolean;
};

export type GroupChatSettingsInput = {
  name?: string;
  description?: string;
  imageUrl?: string;
  /** Anything but open also ends isForEveryone. */
  visibility?: GroupChatVisibility;
  /** true opens the group and adds everyone who is not in it. Community staff only. false keeps the people who are in it. */
  isForEveryone?: boolean;
  whoCanSend?: GroupChatWho;
  whoCanEdit?: GroupChatWho;
  whoCanAdd?: GroupChatWho;
};

export type GroupImportMessage = { senderName: string; senderId: string; text: string; sentAt: number; attachment?: GroupMessageAttachment };

/** Every action of manageGroupChats, with its input. */
export type GroupChatInput =
  /** Opens a Community's chats; makes its Announcements and General chats the first time staff or a member opens them. */
  | { action: 'home'; communityId: string }
  /** Communities the person belongs to that have chats, for "New chat" and forwarding. */
  | { action: 'my_communities' }
  /** id: a UUID made on the device once per form, so a retry finds what the first attempt made instead of making a second. */
  | { action: 'create_community'; id: string; title: string; description: string; imageUrl: string; memberIds: string[] }
  /** isForEveryone: the whole Community, so visibility and memberIds are not used. Older apps leave it out, which means false. */
  | { action: 'create'; id: string; communityId: string; name: string; description: string; imageUrl: string; visibility: GroupChatVisibility; whoCanSend: GroupChatWho; memberIds: string[]; isForEveryone?: boolean }
  | { action: 'update'; chatId: string; settings: GroupChatSettingsInput }
  | { action: 'delete_chat'; chatId: string }
  | { action: 'join'; chatId: string }
  | { action: 'cancel_request'; chatId: string }
  | { action: 'requests'; chatId: string }
  | { action: 'review_request'; chatId: string; userId: string; approve: boolean }
  /** People outside the Community are added to it too, when the caller may do that. */
  | { action: 'add_members'; chatId: string; userIds: string[] }
  | { action: 'add_community_members'; communityId: string; userIds: string[] }
  | { action: 'remove_member'; chatId: string; userId: string }
  | { action: 'set_role'; chatId: string; userId: string; role: GroupChatRole }
  | { action: 'leave'; chatId: string }
  | { action: 'send'; chatId: string; messageId: string; draft: GroupMessageDraft }
  | { action: 'edit'; chatId: string; messageId: string; message: string }
  | { action: 'delete_message'; chatId: string; messageId: string; forEveryone: boolean }
  | { action: 'react'; chatId: string; messageId: string; emoji: string }
  | { action: 'vote'; chatId: string; messageId: string; optionIds: string[] }
  | { action: 'close_poll'; chatId: string; messageId: string }
  | { action: 'pin_message'; chatId: string; messageId: string; pinned: boolean }
  | { action: 'mark_read'; chatId: string; readAt: number }
  | { action: 'mark_unread'; chatId: string }
  | { action: 'typing'; chatId: string; isTyping: boolean }
  /** chatIds: up to 100. mutedUntil 0 unmutes. */
  | { action: 'set_preferences'; chatIds: string[]; isPinned?: boolean; isArchived?: boolean; mutedUntil?: number }
  | { action: 'clear'; chatId: string; seenUntil: number }
  | { action: 'search'; chatId: string; query: string }
  | { action: 'get_invite'; communityId: string; chatId: string }
  | { action: 'reset_invite'; communityId: string; chatId: string }
  | { action: 'preview_invite'; token: string }
  | { action: 'accept_invite'; token: string }
  /** Up to 200 messages a call; importId groups them so they can be undone. Sends no notifications and adds no unread. */
  | { action: 'import_messages'; chatId: string; importId: string; startIndex: number; messages: GroupImportMessage[] }
  | { action: 'undo_import'; chatId: string; importId: string };

export type GroupChatAction = GroupChatInput['action'];

type Done = { success: true };
export type GroupChatResult = {
  home: GroupChatHome;
  my_communities: { communities: { communityId: string; title: string; imageUrl: string; canCreate: boolean }[] };
  create_community: { communityId: string; announcementsChatId: string; generalChatId: string };
  create: { chatId: string; skipped: GroupChatAddSkip[] };
  update: Done;
  delete_chat: Done;
  join: { status: 'joined' | 'requested' };
  cancel_request: Done;
  requests: { requests: GroupChatRequest[] };
  review_request: Done;
  add_members: { added: number; skipped: GroupChatAddSkip[] };
  add_community_members: { added: number; skipped: GroupChatAddSkip[] };
  remove_member: Done;
  set_role: Done;
  leave: Done;
  send: { messageId: string; timestamp: number };
  edit: Done;
  delete_message: Done;
  react: Done;
  vote: Done;
  close_poll: Done;
  pin_message: Done;
  mark_read: Done;
  mark_unread: Done;
  typing: Done;
  set_preferences: Done;
  clear: { clearedAt: number };
  search: { messages: GroupMessage[] };
  get_invite: GroupChatInvite;
  reset_invite: GroupChatInvite;
  preview_invite: GroupChatInvitePreview;
  accept_invite: { communityId: string; chatId: string };
  import_messages: { imported: number };
  undo_import: { removed: number };
};

export const GROUP_CHAT_LIMITS = {
  chatsPerCommunity: 100,
  membersPerChat: 1024,
  nameLength: 80,
  descriptionLength: 500,
  messageLength: 20000,
  pinnedMessages: 3,
  pollOptions: 12,
  editMinutes: 20,
  importBatch: 200,
  /** Over this many members, only chat admins may use @all. */
  mentionAllMembers: 32,
} as const;

/** Someone an admin took out asks again before coming back, so an open chat can have requests too. Hidden chats and Announcements have none. */
export const canHaveJoinRequests = (chat: Pick<GroupChat, 'kind' | 'visibility'>): boolean => chat.kind !== 'announcements' && chat.visibility !== 'hidden';

/** The website address of a chat and of a Community's chats. The app opens both. */
export const groupChatPath = (communityId: string, chatId = ''): string => `/communities/${communityId}?tab=chats${chatId ? `&chat=${chatId}` : ''}`;
/** Not under /communities: app versions without community chats open every link there and would look for a Community called "join". */
export const groupChatInvitePath = (token: string): string => `/join/community/${token}`;
