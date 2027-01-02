import type { FullMessage } from '@/lib/messaging/MessagingService';

type StarredSources = {
    /** Looked up by id, so they may be deleted or older than "Clear chat". */
    found: readonly FullMessage[];
    messages: readonly FullMessage[];
    starredIds: ReadonlySet<string>;
    viewerId: string;
    /** null: not known yet, so nothing older shows. */
    clearedAt: number | null;
};

/** The starred messages this person can still open, oldest first. */
export function mergeStarred({ found, messages, starredIds, viewerId, clearedAt }: StarredSources): FullMessage[] {
    const older = clearedAt === null ? [] : found.filter((message) => !message.isDeletedForEveryone && !message.deletedFor?.includes(viewerId) && message.timestamp.toMillis() > clearedAt);
    const byId = new Map([...older, ...messages].flatMap((message) => (message.id && starredIds.has(message.id) ? [[message.id, message] as const] : [])));
    return [...byId.values()].sort((first, second) => first.timestamp.toMillis() - second.timestamp.toMillis());
}
