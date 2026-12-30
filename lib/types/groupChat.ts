/**
 * Community chats: many chats inside one Community (like a WhatsApp Community), and groups outside any Community. One contract for the website, the app and the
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
export type GroupChatNotifyFor = 'all' | 'mentions';
export type GroupCommunityRole = 'owner' | 'admin' | 'moderator' | 'member' | 'none';

export type GroupChatLastMessage = {
  id: string;
  senderId: string;
  senderName: string;
  preview: string;
  type: GroupMessageType;
};

/** The voice or video call that is going on in a group. Set when it starts and gone when it ends. */
export type GroupOngoingCall = {
  callId: string;
  isVideo: boolean;
  startedBy: string;
  startedByName: string;
  /** Milliseconds, in documents too. */
  startedAt: number;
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
  /** Who may share the group's invite link. Missing on older groups, which means admins. */
  whoCanInvite: GroupChatWho;
  /** A group outside any Community: communityId is '' and it is always hidden. */
  isStandalone: boolean;
  /** false: people added from now on start with an empty chat. Missing on older groups, which means true. */
  newMembersSeeHistory: boolean;
  /** Only admins are listed to people who are not admins. On for Announcements. For the screens; the rules still let members read the list. */
  hidesMembers: boolean;
  /** New messages are deleted this long after they are sent; one of DISAPPEAR_OPTIONS, 0 for never. */
  disappearAfterMs: number;
  memberCount: number;
  pinnedMessageIds: string[];
  /** Message id to the time its pin ends. A pinned message that is not here stays pinned. */
  pinnedUntil: { [messageId: string]: number };
  lastMessage: GroupChatLastMessage | null;
  /** Missing when there is no call. Who is in it is in GroupCall. */
  ongoingCall?: GroupOngoingCall;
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
  /** What this person does in the group ("Coach"), written by themselves. */
  tag?: string;
};

export type GroupMessageType = 'text' | 'sticker' | 'voiceNote' | 'poll' | 'system' | 'task' | 'event' | 'location' | 'contact';
export type GroupMessageAttachment = { url: string; fileName: string; fileType: string; fileSize: number };
/** isImported: the quoted message came from an import, so its sender did not write it here. */
export type GroupMessageReply = { messageId: string; originalMessage: string; originalSenderId: string; originalSenderName: string; isImported?: boolean };
export type GroupPollOption = { id: string; text: string };
/** votes: option id to the voters' user ids. */
export type GroupPoll = { question: string; options: GroupPollOption[]; allowMultiple: boolean; votes: { [optionId: string]: string[] }; closed: boolean;
  /** No votes after this time. */
  closesAt?: number;
  /** The screens show counts only. The votes themselves can still be read by members. */
  hidesVoters?: boolean;
  /** Any member may add options (add_poll_option). */
  allowsNewOptions?: boolean;
};
export type GroupEventResponse = 'going' | 'maybe' | 'no';
export type GroupEvent = {
  title: string;
  description: string;
  place: string;
  startsAt: number;
  endsAt?: number;
  responses: { [userId: string]: GroupEventResponse };
  isCancelled: boolean;
};
export type GroupEventInput = { title: string; description: string; place: string; startsAt: number; endsAt?: number };
export type GroupLocation = { latitude: number; longitude: number; label: string };
/** An Ourlime profile someone shared. The names are filled in by the server. */
export type GroupContact = { userId: string; name: string; userName: string; profileImage: string };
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
  event?: GroupEvent;
  location?: GroupLocation;
  contact?: GroupContact;
  /** Photos and videos sent together share this id; the screens show neighbours with the same id as one album. */
  albumId?: string;
  /** Announcements only: how many replies it has (GroupAnnouncementReply). */
  replyCount?: number;
  /** Disappearing messages: hidden from this time, and deleted soon after. */
  expiresAt?: number;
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

/** groupChats/{chatId}/messages/{messageId}/announcementReplies/{replyId}. Kept apart from messages, so older apps do not show them in the chat. */
export type GroupAnnouncementReply = {
  id: string;
  senderId: string;
  senderName: string;
  senderImage: string;
  message: string;
  timestamp: number;
  isDeletedForEveryone?: boolean;
  /** Who removed it, when that was an admin and not the sender. */
  deletedBy?: string;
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
  /** mentions: only messages that mention this person or everyone, or answer them, notify. Missing means all. */
  notifyFor?: GroupChatNotifyFor;
  /** The call to show "Ongoing call" for in the list; missing when there is none. */
  ongoingCall?: GroupOngoingCall;
};

export type GroupCallParticipant = {
  userId: string;
  name: string;
  profileImage: string;
  /** Their user id in the Agora channel, to know whose sound and picture is whose. New each time they join. */
  uid: number;
  /** The device they are on. Someone who joins on another device leaves the call on the first one. */
  sessionId: string;
  joinedAt: number;
};

/**
 * groupChats/{chatId}/calls/current: the call that is going on, for the group's members. The document is there only while
 * the call is; its participants change when somebody comes or goes. joinedAt and startedAt are milliseconds in it too.
 */
export type GroupCall = GroupOngoingCall & {
  chatId: string;
  participants: { [userId: string]: GroupCallParticipant };
};

/** What a device needs to enter the Agora channel. The token is short; every call_heartbeat brings a new one. */
export type GroupCallCredentials = { appId: string; token: string; channelName: string; uid: number; expiresAt: number };
/**
 * in_call: go on. left: the server let this person go because nothing was heard from them; join_call brings them back.
 * elsewhere: they joined on another device. ended: the call is over.
 */
export type GroupCallStatus = 'in_call' | 'left' | 'elsewhere' | 'ended';

/** users/{userId}/chatLists/{listId}: the person's own lists of 1:1 and group chats. Only they can read and write them (firestore.rules). */
export type ChatList = { id: string; name: string; chatIds: string[]; createdAt: number };
/** The list that always exists. */
export const FAVORITES_LIST_ID = 'favorites';

export type GroupChatRequest = { userId: string; name: string; userName: string; profileImage: string; requestedAt: number };

/** A chat in the Community home: the chat, and what the viewer may do with it. */
export type GroupChatListItem = GroupChat & { isMember: boolean; viewerRole: GroupChatRole | 'none'; hasRequested: boolean; pendingRequests: number; canInvite: boolean };

/** A group a member asked the Community's staff to make. */
export type GroupChatSuggestion = {
  id: string; name: string; description: string; imageUrl: string; visibility: GroupChatVisibility;
  suggestedBy: string; suggestedByName: string; suggestedByImage: string; createdAt: number;
};
export type GroupUpcomingEvent = { chatId: string; chatName: string; messageId: string; event: GroupEvent };

export type GroupChatHome = {
  communityId: string;
  title: string;
  imageUrl: string;
  memberCount: number;
  viewerIsMember: boolean;
  canCreate: boolean;
  /** Community owner and admins: manage every chat, invite links and importing. */
  canManage: boolean;
  viewerRole: GroupCommunityRole;
  /** The Community's owner and admins: they are admins of every group they are in. Only for its members; missing from older servers. */
  communityOwnerId?: string;
  communityAdminIds?: string[];
  /** A member who may not make groups may suggest one. */
  canSuggest: boolean;
  /** Suggestions waiting for an answer: all of them for those who may make groups, else the person's own. */
  pendingSuggestions: number;
  /** Next events in the groups the person is in, soonest first. At most 10. */
  upcomingEvents: GroupUpcomingEvent[];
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
  poll?: { question: string; options: string[]; allowMultiple: boolean; closesAt?: number; hidesVoters?: boolean; allowsNewOptions?: boolean };
  task?: GroupTaskLink;
  event?: GroupEventInput;
  location?: GroupLocation;
  contact?: { userId: string };
  albumId?: string;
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
  whoCanInvite?: GroupChatWho;
  newMembersSeeHistory?: boolean;
  hidesMembers?: boolean;
  disappearAfterMs?: number;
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
  /** A group outside any Community. Everyone chosen is added at once, as with add_members. */
  | { action: 'create_group'; id: string; name: string; description: string; imageUrl: string; whoCanSend: GroupChatWho; memberIds: string[] }
  /** Puts a group in a Community, or moves it to another one. The caller manages the group and makes groups in the Community. Its people join the Community. */
  | { action: 'link_group'; chatId: string; communityId: string; visibility: GroupChatVisibility }
  /** Takes a group out of its Community; it carries on with the same people and messages. */
  | { action: 'unlink_group'; chatId: string }
  /** id: a UUID made on the device; it becomes the group's id when it is approved. */
  | { action: 'suggest_group'; id: string; communityId: string; name: string; description: string; imageUrl: string; visibility: GroupChatVisibility }
  | { action: 'group_suggestions'; communityId: string }
  | { action: 'review_group_suggestion'; suggestionId: string; approve: boolean }
  | { action: 'cancel_group_suggestion'; suggestionId: string }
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
  /** Several people at once, with one line in the chat. Whoever may not be removed is left in and comes back in `kept`. */
  | { action: 'remove_members'; chatId: string; userIds: string[] }
  | { action: 'set_role'; chatId: string; userId: string; role: GroupChatRole }
  | { action: 'leave'; chatId: string }
  | { action: 'send'; chatId: string; messageId: string; draft: GroupMessageDraft }
  | { action: 'edit'; chatId: string; messageId: string; message: string }
  | { action: 'delete_message'; chatId: string; messageId: string; forEveryone: boolean }
  | { action: 'react'; chatId: string; messageId: string; emoji: string }
  | { action: 'vote'; chatId: string; messageId: string; optionIds: string[] }
  | { action: 'close_poll'; chatId: string; messageId: string }
  | { action: 'add_poll_option'; chatId: string; messageId: string; text: string }
  | { action: 'respond_event'; chatId: string; messageId: string; response: GroupEventResponse }
  /** By whoever made the event, or a group admin. */
  | { action: 'update_event'; chatId: string; messageId: string; event: GroupEventInput }
  | { action: 'cancel_event'; chatId: string; messageId: string }
  | { action: 'reply_announcement'; chatId: string; messageId: string; replyId: string; message: string }
  | { action: 'delete_announcement_reply'; chatId: string; messageId: string; replyId: string }
  /** Shows someone who joined without history the newest messages from before they joined. */
  | { action: 'share_history'; chatId: string; userId: string; count: number }
  /** '' removes it. */
  | { action: 'set_my_tag'; chatId: string; tag: string }
  /** Tells Ourlime's moderators about a whole group. Nobody in the group is told. */
  | { action: 'report_group'; chatId: string; reason: string; details: string }
  /** durationMs: one of PIN_DURATIONS. Left out by older apps, which means until it is unpinned. */
  | { action: 'pin_message'; chatId: string; messageId: string; pinned: boolean; durationMs?: number }
  | { action: 'mark_read'; chatId: string; readAt: number }
  | { action: 'mark_unread'; chatId: string }
  | { action: 'typing'; chatId: string; isTyping: boolean }
  /** chatIds: up to 100. mutedUntil 0 unmutes. */
  | { action: 'set_preferences'; chatIds: string[]; isPinned?: boolean; isArchived?: boolean; mutedUntil?: number; notifyFor?: GroupChatNotifyFor }
  | { action: 'clear'; chatId: string; seenUntil: number }
  | { action: 'search'; chatId: string; query: string }
  | { action: 'get_invite'; communityId: string; chatId: string }
  | { action: 'reset_invite'; communityId: string; chatId: string }
  | { action: 'preview_invite'; token: string }
  | { action: 'accept_invite'; token: string }
  /** Up to 200 messages a call; importId groups them so they can be undone. Sends no notifications and adds no unread. */
  | { action: 'import_messages'; chatId: string; importId: string; startIndex: number; messages: GroupImportMessage[] }
  | { action: 'undo_import'; chatId: string; importId: string }
  /**
   * Starts a call, or joins the one that is going on. Starting needs whoCanSend; every member may join.
   * sessionId: a UUID the device makes each time it enters a call, and sends with every request about it.
   */
  | { action: 'start_call'; chatId: string; sessionId: string; isVideo: boolean }
  | { action: 'join_call'; chatId: string; sessionId: string }
  /** Every GROUP_CALL_HEARTBEAT_MS while in the call. Someone who is not heard for GROUP_CALL_SILENT_MS is taken out. */
  | { action: 'call_heartbeat'; chatId: string; sessionId: string }
  /** The call ends when the last person leaves. */
  | { action: 'leave_call'; chatId: string; sessionId: string };

export type GroupChatAction = GroupChatInput['action'];

type Done = { success: true };
export type GroupChatResult = {
  home: GroupChatHome;
  my_communities: { communities: { communityId: string; title: string; imageUrl: string; canCreate: boolean }[] };
  create_community: { communityId: string; announcementsChatId: string; generalChatId: string };
  create: { chatId: string; skipped: GroupChatAddSkip[] };
  create_group: { chatId: string; skipped: GroupChatAddSkip[] };
  /** skipped: people who may not enter the Community; they are no longer in the group. */
  link_group: { skipped: GroupChatAddSkip[] };
  unlink_group: Done;
  suggest_group: Done;
  group_suggestions: { suggestions: GroupChatSuggestion[] };
  review_group_suggestion: { chatId: string };
  cancel_group_suggestion: Done;
  add_poll_option: Done;
  respond_event: Done;
  update_event: Done;
  cancel_event: Done;
  reply_announcement: { replyId: string; timestamp: number };
  delete_announcement_reply: Done;
  share_history: Done;
  set_my_tag: Done;
  report_group: Done;
  update: Done;
  delete_chat: Done;
  join: { status: 'joined' | 'requested' };
  cancel_request: Done;
  requests: { requests: GroupChatRequest[] };
  review_request: Done;
  add_members: { added: number; skipped: GroupChatAddSkip[] };
  add_community_members: { added: number; skipped: GroupChatAddSkip[] };
  remove_member: Done;
  remove_members: { removed: number; kept: string[] };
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
  start_call: { call: GroupCall; credentials: GroupCallCredentials };
  join_call: { call: GroupCall; credentials: GroupCallCredentials };
  /** credentials only with in_call. */
  call_heartbeat: { status: GroupCallStatus; credentials: GroupCallCredentials | null };
  leave_call: Done;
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
  tagLength: 30,
  announcementReplyLength: 2000,
  openSuggestions: 5,
  albumItems: 30,
  callPeople: 32,
} as const;

export const GROUP_CALL_HEARTBEAT_MS = 30_000;
export const GROUP_CALL_SILENT_MS = 95_000;

const DAY_MS = 24 * 3600 * 1000;
/** Choices for disappearing messages; 0 is off. */
export const DISAPPEAR_OPTIONS: readonly number[] = [0, DAY_MS, 7 * DAY_MS, 90 * DAY_MS];
export const PIN_DURATIONS: readonly number[] = [DAY_MS, 7 * DAY_MS, 30 * DAY_MS];
/** How many earlier messages share_history may show. */
export const HISTORY_COUNTS: readonly number[] = [25, 50, 100];

/** Someone an admin took out asks again before coming back, so an open chat can have requests too. Hidden chats and Announcements have none. */
export const canHaveJoinRequests = (chat: Pick<GroupChat, 'kind' | 'visibility'>): boolean => chat.kind !== 'announcements' && chat.visibility !== 'hidden';

/** The website address of a chat and of a Community's chats. The app opens both. */
export const groupChatPath = (communityId: string, chatId = ''): string =>
  (communityId ? `/communities/${communityId}?tab=chats${chatId ? `&chat=${chatId}` : ''}` : `/messages?chat=${chatId}`);
/** Not under /communities: app versions without community chats open every link there and would look for a Community called "join". */
export const groupChatInvitePath = (token: string): string => `/join/community/${token}`;
