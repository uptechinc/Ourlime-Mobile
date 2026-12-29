import type { GroupMessage, GroupMessageDraft, GroupPoll } from '@/lib/types/groupChat';

/** A community chat message on this phone. The extra fields are never stored. */
export type GroupTimelineMessage = GroupMessage & {
  /** 'pending': on screen, not saved yet (sending clock). 'failed': the bubble says "Not sent. Tap to retry". */
  localState?: 'pending' | 'failed';
  /** Built on this phone after the server answered; the server's own copy replaces it when it arrives. */
  isLocalCopy?: true;
};

const isServerCopy = (message: GroupTimelineMessage): boolean => !message.localState && !message.isLocalCopy;
const oldestFirst = (left: GroupTimelineMessage, right: GroupTimelineMessage): number => left.timestamp - right.timestamp || (left.id < right.id ? -1 : left.id > right.id ? 1 : 0);

/**
 * One list, oldest first, one entry per id. A newer copy wins, except that a copy made on this phone never replaces the
 * server's: the live message can arrive before the send call answers, or after that call was given up as failed.
 */
export function mergeGroupMessages(current: readonly GroupTimelineMessage[], incoming: readonly GroupTimelineMessage[]): GroupTimelineMessage[] {
  const byId = new Map(current.map((message) => [message.id, message]));
  incoming.forEach((message) => {
    const known = byId.get(message.id);
    if (known && isServerCopy(known) && !isServerCopy(message)) return;
    byId.set(message.id, message);
  });
  return [...byId.values()].sort(oldestFirst);
}

/**
 * Whether messages can be missing between what is shown and the newest ones from the server (`newest`, oldest first): the
 * phone was away for more of them than fit in the live list, or an import added older ones.
 */
export function hasGroupTimelineGap(shown: readonly GroupTimelineMessage[], newest: readonly GroupTimelineMessage[]): boolean {
  if (newest.length === 0 || !shown.some(isServerCopy)) return false;
  return !shown.some((message) => message.id === newest[0].id);
}

/** Applies changes only to messages already in the list; returns the same list when nothing changed. */
export function updateShownGroupMessages(current: GroupTimelineMessage[], incoming: readonly GroupTimelineMessage[]): GroupTimelineMessage[] {
  const byId = new Map(incoming.map((message) => [message.id, message]));
  let changed = false;
  const next = current.map((message) => {
    const update = byId.get(message.id);
    if (!update || update === message) return message;
    changed = true;
    return update;
  });
  return changed ? next : current;
}

/** Whether the person may see this message: not hidden by them, and newer than their last "Clear chat". */
export function isGroupMessageVisible(message: GroupMessage, userId: string, clearedAt: number): boolean {
  return message.timestamp > clearedAt && !(message.deletedFor ?? []).includes(userId);
}

/** The reactions after this person taps an emoji: on when it was off, off when it was on. One person has one reaction, as on the server. */
export function toggleGroupReaction(reactions: GroupMessage['reactions'], emoji: string, userId: string): { [emoji: string]: string[] } {
  const next = Object.fromEntries(Object.entries(reactions ?? {})
    .map(([key, users]): [string, string[]] => [key, users.filter((user) => user !== userId)])
    .filter(([, users]) => users.length > 0));
  if (!(reactions?.[emoji] ?? []).includes(userId)) next[emoji] = [...(next[emoji] ?? []), userId];
  return next;
}

/** The poll after this person votes; their earlier vote is replaced, and no options takes it back. */
export function voteInGroupPoll(poll: GroupPoll, optionIds: readonly string[], userId: string): GroupPoll {
  const votes = Object.fromEntries(poll.options.map(({ id }) => {
    const others = (poll.votes[id] ?? []).filter((voter) => voter !== userId);
    return [id, optionIds.includes(id) ? [...others, userId] : others];
  }));
  return { ...poll, votes };
}

/** How many other members have read up to this message. */
export function countGroupReaders(message: GroupMessage, members: readonly { userId: string; lastReadAt: number }[]): number {
  return members.filter((member) => member.userId !== message.senderId && member.lastReadAt >= message.timestamp).length;
}

type DraftAuthor = { userId: string; name: string; profileImage: string };

/** The copy of a message shown the moment Send is pressed. */
export function pendingGroupMessage(id: string, timestamp: number, author: DraftAuthor, draft: GroupMessageDraft): GroupTimelineMessage & { id: string } {
  const type = draft.sticker ? 'sticker' : draft.voiceNote ? 'voiceNote' : draft.poll ? 'poll' : draft.task ? 'task' : 'text';
  return {
    id,
    senderId: author.userId,
    senderName: author.name,
    senderImage: author.profileImage,
    message: draft.message.trim(),
    type,
    timestamp,
    localState: 'pending',
    ...(draft.replyTo ? { replyTo: draft.replyTo } : {}),
    ...(draft.attachment ? { attachment: draft.attachment } : {}),
    ...(draft.sticker ?? {}),
    ...(draft.voiceNote ?? {}),
    ...(draft.poll ? { poll: { question: draft.poll.question, options: draft.poll.options.map((option, index) => ({ id: `pending-${index}`, text: option })), allowMultiple: draft.poll.allowMultiple, votes: {}, closed: false } } : {}),
    ...(draft.task ? { task: draft.task } : {}),
    ...(draft.mentions ? { mentions: draft.mentions } : {}),
    ...(draft.mentionsAll ? { mentionsAll: true } : {}),
    ...(draft.isForwarded ? { isForwarded: true } : {}),
  };
}
