import type {
  GroupAnnouncementReply,
  GroupCall,
  GroupCallParticipant,
  GroupChat,
  GroupChatKind,
  GroupChatLastMessage,
  GroupChatMember,
  GroupChatRole,
  GroupChatSummary,
  GroupChatVisibility,
  GroupChatWho,
  GroupChatNotifyFor,
  GroupContact,
  GroupEvent,
  GroupEventResponse,
  GroupLocation,
  GroupMessage,
  GroupMessageAttachment,
  GroupMessageReply,
  GroupMessageType,
  GroupOngoingCall,
  GroupPoll,
  GroupTaskLink,
} from '@/lib/types/groupChat';

/** A stored document's fields, before they are checked. */
export type GroupChatFields = { [field: string]: unknown };

const MESSAGE_TYPES: readonly GroupMessageType[] = ['text', 'sticker', 'voiceNote', 'poll', 'system', 'task', 'event', 'location', 'contact'];
const EVENT_RESPONSES: readonly GroupEventResponse[] = ['going', 'maybe', 'no'];
const CHAT_KINDS: readonly GroupChatKind[] = ['announcements', 'general', 'group'];
const VISIBILITIES: readonly GroupChatVisibility[] = ['open', 'request', 'hidden'];

const isFields = (value: unknown): value is GroupChatFields => typeof value === 'object' && value !== null && !Array.isArray(value);
const fieldsOf = (value: unknown): GroupChatFields => (isFields(value) ? value : {});
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);
const oneOf = <TValue extends string>(value: unknown, allowed: readonly TValue[], fallback: TValue): TValue => allowed.find((entry) => entry === value) ?? fallback;
const who = (value: unknown, fallback: GroupChatWho): GroupChatWho => oneOf(value, ['all', 'admins'], fallback);
const role = (value: unknown): GroupChatRole => oneOf(value, ['admin', 'member'], 'member');

/** Milliseconds from a Firestore timestamp (live, or saved on the phone as plain fields) or from a number. 0 when missing. */
export function groupChatTime(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (!isFields(value)) return 0;
  const seconds = value.seconds ?? value._seconds;
  if (typeof seconds !== 'number') return 0;
  const nanoseconds = value.nanoseconds ?? value._nanoseconds;
  return seconds * 1000 + Math.floor((typeof nanoseconds === 'number' ? nanoseconds : 0) / 1_000_000);
}

const listsOf = (value: unknown): { [key: string]: string[] } => Object.fromEntries(
  Object.entries(fieldsOf(value)).map(([key, entries]) => [key, texts(entries)]).filter(([, entries]) => entries.length > 0),
);

function mapReply(value: unknown): GroupMessageReply | undefined {
  const reply = fieldsOf(value);
  if (!text(reply.messageId)) return undefined;
  return {
    messageId: text(reply.messageId),
    originalMessage: text(reply.originalMessage),
    originalSenderId: text(reply.originalSenderId),
    originalSenderName: text(reply.originalSenderName),
    ...(reply.isImported === true ? { isImported: true } : {}),
  };
}

function mapAttachment(value: unknown): GroupMessageAttachment | undefined {
  const attachment = fieldsOf(value);
  if (!text(attachment.url)) return undefined;
  return { url: text(attachment.url), fileName: text(attachment.fileName), fileType: text(attachment.fileType), fileSize: count(attachment.fileSize) };
}

function mapPoll(value: unknown): GroupPoll | undefined {
  const poll = fieldsOf(value);
  if (!Array.isArray(poll.options)) return undefined;
  return {
    question: text(poll.question),
    options: poll.options.map(fieldsOf).filter((option) => text(option.id)).map((option) => ({ id: text(option.id), text: text(option.text) })),
    allowMultiple: poll.allowMultiple === true,
    votes: listsOf(poll.votes),
    closed: poll.closed === true,
    ...(groupChatTime(poll.closesAt) ? { closesAt: groupChatTime(poll.closesAt) } : {}),
    ...(poll.hidesVoters === true ? { hidesVoters: true } : {}),
    ...(poll.allowsNewOptions === true ? { allowsNewOptions: true } : {}),
  };
}

function mapTask(value: unknown): GroupTaskLink | undefined {
  const task = fieldsOf(value);
  if (!text(task.taskId)) return undefined;
  return {
    projectId: text(task.projectId),
    taskId: text(task.taskId),
    title: text(task.title),
    ...(text(task.projectName) ? { projectName: text(task.projectName) } : {}),
    ...(text(task.assigneeName) ? { assigneeName: text(task.assigneeName) } : {}),
    ...(text(task.dueDate) ? { dueDate: text(task.dueDate) } : {}),
  };
}

/** Exported for the events in a Community's home, which come from the server and are not checked elsewhere. */
export function mapGroupEvent(value: unknown): GroupEvent | undefined {
  const event = fieldsOf(value);
  const startsAt = groupChatTime(event.startsAt);
  if (!text(event.title) || !startsAt) return undefined;
  const endsAt = groupChatTime(event.endsAt);
  return {
    title: text(event.title),
    description: text(event.description),
    place: text(event.place),
    startsAt,
    ...(endsAt ? { endsAt } : {}),
    responses: Object.fromEntries(Object.entries(fieldsOf(event.responses)).flatMap(([userId, answer]) => {
      const response = EVENT_RESPONSES.find((entry) => entry === answer);
      return response ? [[userId, response]] : [];
    })),
    isCancelled: event.isCancelled === true,
  };
}

function mapLocation(value: unknown): GroupLocation | undefined {
  const { latitude, longitude, label } = fieldsOf(value);
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)) return undefined;
  return { latitude, longitude, label: text(label) };
}

function mapContact(value: unknown): GroupContact | undefined {
  const contact = fieldsOf(value);
  if (!text(contact.userId)) return undefined;
  return { userId: text(contact.userId), name: text(contact.name), userName: text(contact.userName), profileImage: text(contact.profileImage) };
}

function mapLastMessage(value: unknown): GroupChatLastMessage | null {
  const last = fieldsOf(value);
  if (!text(last.id)) return null;
  return { id: text(last.id), senderId: text(last.senderId), senderName: text(last.senderName), preview: text(last.preview), type: oneOf(last.type, MESSAGE_TYPES, 'text') };
}

function mapOngoingCall(value: unknown): GroupOngoingCall | undefined {
  const call = fieldsOf(value);
  if (!text(call.callId)) return undefined;
  return { callId: text(call.callId), isVideo: call.isVideo === true, startedBy: text(call.startedBy), startedByName: text(call.startedByName) || 'Someone', startedAt: groupChatTime(call.startedAt) };
}

/** groupChats/{chatId}/calls/current; null when it holds no call. */
export function mapGroupCall(chatId: string, value: unknown): GroupCall | null {
  const call = mapOngoingCall(value);
  if (!call) return null;
  const participants = Object.entries(fieldsOf(fieldsOf(value).participants)).map(([userId, entry]): [string, GroupCallParticipant] => {
    const person = fieldsOf(entry);
    return [userId, { userId, name: text(person.name) || 'Member', profileImage: text(person.profileImage), uid: count(person.uid), sessionId: text(person.sessionId), joinedAt: groupChatTime(person.joinedAt) }];
  });
  return { ...call, chatId, participants: Object.fromEntries(participants) };
}

/** groupChats/{chatId}. An unknown "who may" value counts as admins only, so the app never offers what the server refuses. */
export function mapGroupChat(id: string, value: unknown): GroupChat {
  const chat = fieldsOf(value);
  const ongoingCall = mapOngoingCall(chat.ongoingCall);
  return {
    id,
    communityId: text(chat.communityId),
    communityTitle: text(chat.communityTitle),
    communityImageUrl: text(chat.communityImageUrl),
    kind: oneOf(chat.kind, CHAT_KINDS, 'group'),
    name: text(chat.name),
    description: text(chat.description),
    imageUrl: text(chat.imageUrl),
    visibility: oneOf(chat.visibility, VISIBILITIES, 'hidden'),
    isForEveryone: chat.isForEveryone === true,
    whoCanSend: who(chat.whoCanSend, 'admins'),
    whoCanEdit: who(chat.whoCanEdit, 'admins'),
    whoCanAdd: who(chat.whoCanAdd, 'admins'),
    whoCanInvite: who(chat.whoCanInvite, 'admins'),
    isStandalone: chat.isStandalone === true,
    newMembersSeeHistory: chat.newMembersSeeHistory !== false,
    hidesMembers: typeof chat.hidesMembers === 'boolean' ? chat.hidesMembers : chat.kind === 'announcements',
    disappearAfterMs: count(chat.disappearAfterMs),
    memberCount: count(chat.memberCount),
    pinnedMessageIds: texts(chat.pinnedMessageIds),
    pinnedUntil: Object.fromEntries(Object.entries(fieldsOf(chat.pinnedUntil)).map(([messageId, until]) => [messageId, count(until)])),
    lastMessage: mapLastMessage(chat.lastMessage),
    ...(ongoingCall ? { ongoingCall } : {}),
    lastActivityAt: groupChatTime(chat.lastActivityAt),
    createdBy: text(chat.createdBy),
    createdAt: groupChatTime(chat.createdAt),
  };
}

export function mapGroupMember(userId: string, value: unknown): GroupChatMember {
  const member = fieldsOf(value);
  return {
    userId,
    name: text(member.name),
    userName: text(member.userName),
    profileImage: text(member.profileImage),
    role: role(member.role),
    joinedAt: groupChatTime(member.joinedAt),
    lastReadAt: groupChatTime(member.lastReadAt),
    ...(text(member.tag) ? { tag: text(member.tag) } : {}),
  };
}

export function mapAnnouncementReply(id: string, value: unknown): GroupAnnouncementReply {
  const reply = fieldsOf(value);
  return {
    id,
    senderId: text(reply.senderId),
    senderName: text(reply.senderName),
    senderImage: text(reply.senderImage),
    message: text(reply.message),
    timestamp: groupChatTime(reply.timestamp),
    ...(reply.isDeletedForEveryone === true ? { isDeletedForEveryone: true } : {}),
    ...(text(reply.deletedBy) ? { deletedBy: text(reply.deletedBy) } : {}),
  };
}

export function mapGroupMessage(id: string, value: unknown): GroupMessage {
  const message = fieldsOf(value);
  const replyTo = mapReply(message.replyTo);
  const attachment = mapAttachment(message.attachment);
  const poll = mapPoll(message.poll);
  const task = mapTask(message.task);
  const event = mapGroupEvent(message.event);
  const location = mapLocation(message.location);
  const contact = mapContact(message.contact);
  return {
    id,
    senderId: text(message.senderId),
    senderName: text(message.senderName),
    senderImage: text(message.senderImage),
    message: text(message.message),
    type: oneOf(message.type, MESSAGE_TYPES, 'text'),
    timestamp: groupChatTime(message.timestamp),
    ...(replyTo ? { replyTo } : {}),
    ...(attachment ? { attachment } : {}),
    ...(text(message.stickerUrl) ? {
      stickerId: text(message.stickerId),
      stickerUrl: text(message.stickerUrl),
      packId: text(message.packId),
      ...(count(message.stickerWidth) ? { stickerWidth: count(message.stickerWidth) } : {}),
      ...(count(message.stickerHeight) ? { stickerHeight: count(message.stickerHeight) } : {}),
    } : {}),
    ...(text(message.audioUrl) ? { audioUrl: text(message.audioUrl), audioDuration: count(message.audioDuration) } : {}),
    ...(poll ? { poll } : {}),
    ...(task ? { task } : {}),
    ...(event ? { event } : {}),
    ...(location ? { location } : {}),
    ...(contact ? { contact } : {}),
    ...(text(message.albumId) ? { albumId: text(message.albumId) } : {}),
    ...(count(message.replyCount) > 0 ? { replyCount: count(message.replyCount) } : {}),
    ...(groupChatTime(message.expiresAt) ? { expiresAt: groupChatTime(message.expiresAt) } : {}),
    mentions: texts(message.mentions),
    mentionsAll: message.mentionsAll === true,
    isForwarded: message.isForwarded === true,
    isEdited: message.isEdited === true,
    isDeletedForEveryone: message.isDeletedForEveryone === true,
    ...(text(message.deletedBy) ? { deletedBy: text(message.deletedBy) } : {}),
    deletedFor: texts(message.deletedFor),
    reactions: listsOf(message.reactions),
    ...(text(message.importedBy) ? { importedBy: text(message.importedBy) } : {}),
  };
}

export function mapGroupSummary(chatId: string, value: unknown): GroupChatSummary {
  const row = fieldsOf(value);
  const ongoingCall = mapOngoingCall(row.ongoingCall);
  return {
    chatId,
    communityId: text(row.communityId),
    communityTitle: text(row.communityTitle),
    communityImageUrl: text(row.communityImageUrl),
    kind: oneOf(row.kind, CHAT_KINDS, 'group'),
    name: text(row.name),
    imageUrl: text(row.imageUrl),
    role: role(row.role),
    unreadCount: count(row.unreadCount),
    mentionCount: count(row.mentionCount),
    lastMessagePreview: text(row.lastMessagePreview),
    lastMessageSenderId: text(row.lastMessageSenderId),
    lastMessageSenderName: text(row.lastMessageSenderName),
    lastMessageType: row.lastMessageType ? oneOf(row.lastMessageType, MESSAGE_TYPES, 'text') : '',
    lastActivityAt: groupChatTime(row.lastActivityAt),
    lastReadAt: groupChatTime(row.lastReadAt),
    clearedAt: groupChatTime(row.clearedAt),
    isPinned: row.isPinned === true,
    isArchived: row.isArchived === true,
    mutedUntil: groupChatTime(row.mutedUntil),
    isCommunityMuted: row.isCommunityMuted === true,
    notifyFor: oneOf<GroupChatNotifyFor>(row.notifyFor, ['all', 'mentions'], 'all'),
    ...(ongoingCall ? { ongoingCall } : {}),
  };
}
