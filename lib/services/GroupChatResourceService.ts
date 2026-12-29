import type { Unsubscribe } from 'firebase/firestore';
import { useGroupChatStore } from '@/lib/store/useGroupChatStore';
import type { GroupChatNotifyFor, GroupChatSummary } from '@/lib/types/groupChat';
import { createIdleResource } from '@/lib/types/resourceState';
import { DiagnosticLogService } from './DiagnosticLogService';
import { groupChatLiveService } from './GroupChatLiveService';
import { groupChatMessageService } from './GroupChatMessageService';
import { GROUP_CHATS_CACHE, groupChatService, isGroupChatRefusal } from './GroupChatService';
import { localCacheService } from './LocalCacheService';
import { ResourceErrorService } from './ResourceErrorService';

const ROWS_CACHE_KEY = 'latest';
const ROWS_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 300;
/** While a chat is open, "read up to here" goes to the server at most this often. */
const READ_INTERVAL_MS = 1_500;
/** A read that could not be sent goes again after this long, twice as long each time. */
const READ_RETRY_MS = 5_000;
const LONGEST_READ_RETRY_MS = 60_000;
const READ_RETRIES = 10;
const PREFERENCES_BATCH = 100;

export type GroupChatPreferences = { isPinned?: boolean; isArchived?: boolean; mutedUntil?: number; notifyFor?: GroupChatNotifyFor };

/** A change shown before the server confirms it. `changes: null` takes the rows off the list. */
type PendingChange = { chatIds: readonly string[]; changes: Partial<GroupChatSummary> | null };
type PendingRead = { readAt: number; sentAt: number };

const byActivity = (left: GroupChatSummary, right: GroupChatSummary): number => right.lastActivityAt - left.lastActivityAt;

function applyChange(rows: GroupChatSummary[], { chatIds, changes }: PendingChange): GroupChatSummary[] {
  return changes === null
    ? rows.filter((row) => !chatIds.includes(row.chatId))
    : rows.map((row) => (chatIds.includes(row.chatId) ? { ...row, ...changes } : row));
}

/**
 * The person's community chat rows: live from Firestore, kept on the phone, with their own changes shown at once.
 * Every change method puts the rows back and rejects when the server refuses, so the screen can say so in a toast.
 */
export class GroupChatResourceService {
  private static instance: GroupChatResourceService;
  private readonly logger = DiagnosticLogService.getInstance();
  private readonly errorService = ResourceErrorService.getInstance();
  private readonly pendingChanges = new Set<PendingChange>();
  private readonly pendingReads = new Map<string, PendingRead>();
  /** Reads the server does not know of yet, because sending them failed: the time read up to. */
  private readonly failedReads = new Map<string, number>();
  private readRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private readRetries = 0;
  private userId: string | null = null;
  /** The rows as the server has them, without pending changes; null until the first ones arrive. */
  private savedRows: GroupChatSummary[] | null = null;
  private unsubscribe: Unsubscribe | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private openChatId: string | null = null;

  private constructor() {}

  public static getInstance(): GroupChatResourceService {
    if (!GroupChatResourceService.instance) GroupChatResourceService.instance = new GroupChatResourceService();
    return GroupChatResourceService.instance;
  }

  /** Shows the rows saved on this phone, then follows the live ones. Safe to call again. */
  public start(userId: string): void {
    if (this.userId !== userId) {
      this.clear();
      this.userId = userId;
      void this.hydrate(userId);
    }
    if (this.unsubscribe) return;
    this.unsubscribe = groupChatLiveService.subscribeRows(userId, (rows) => {
      if (this.userId !== userId) return;
      this.savedRows = rows;
      this.publish('network');
      this.scheduleSave();
    }, (error) => {
      this.logger.warn('GroupChatResourceService', 'rows:error', { error: error.message });
      // A listener that failed is over; the next start (app back on screen) opens a new one.
      this.unsubscribe = null;
      if (this.userId !== userId) return;
      const { rows, setRows } = useGroupChatStore.getState();
      setRows({ ...rows, status: rows.data ? 'ready' : 'error', isStale: true, error: this.errorService.normalize(error, 'Could not load your groups.') });
    });
    this.readRetries = 0;
    this.sendFailedReads();
  }

  /** The app went to the background: stop listening and keep the rows. */
  public pause(): void {
    if (this.readRetryTimer) clearTimeout(this.readRetryTimer);
    this.readRetryTimer = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Signed out, or another account: nothing of the previous person stays in memory. */
  public clear(): void {
    this.pause();
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.userId = null;
    this.savedRows = null;
    this.openChatId = null;
    this.pendingChanges.clear();
    this.pendingReads.clear();
    this.failedReads.clear();
    useGroupChatStore.getState().setRows(createIdleResource<GroupChatSummary[]>());
  }

  /** The chat on screen, or null. Its row shows no unread count while it is open. */
  public setOpenChat(chatId: string | null): void {
    if (this.openChatId === chatId) return;
    this.openChatId = chatId;
    if (this.savedRows) this.publish(useGroupChatStore.getState().rows.source);
  }

  /** For skipping notifications of the chat being read. */
  public isOpen(chatId: string): boolean {
    return this.openChatId === chatId;
  }

  /** The row as the server has it, with its real unread count even while the chat is open. */
  public savedRow(chatId: string): GroupChatSummary | null {
    return this.savedRows?.find((row) => row.chatId === chatId) ?? null;
  }

  /** mutedUntil: milliseconds, MUTED_ALWAYS for always, 0 to unmute. */
  public async setPreferences(chatIds: readonly string[], preferences: GroupChatPreferences): Promise<void> {
    if (chatIds.length === 0) return;
    await this.change({ chatIds, changes: preferences }, async () => {
      for (let start = 0; start < chatIds.length; start += PREFERENCES_BATCH) {
        await groupChatService.call<'set_preferences'>({ action: 'set_preferences', chatIds: chatIds.slice(start, start + PREFERENCES_BATCH), ...preferences });
      }
    });
  }

  public async markUnread(chatId: string): Promise<void> {
    this.failedReads.delete(chatId);
    // A read still waiting to be sent would undo this.
    this.pendingReads.delete(chatId);
    const unreadCount = Math.max(1, this.savedRow(chatId)?.unreadCount ?? 0);
    await this.change({ chatIds: [chatId], changes: { unreadCount } }, () => groupChatService.call<'mark_unread'>({ action: 'mark_unread', chatId }));
  }

  /**
   * Everything up to `readAt` (the newest message's time) was read. Quick repeats are joined, and nothing is sent when
   * the server already knows. Never rejects: what could not be sent goes again after a while, or when the app comes back.
   */
  public markRead(chatId: string, readAt: number): void {
    const waiting = this.pendingReads.get(chatId);
    if (waiting) {
      waiting.readAt = Math.max(waiting.readAt, readAt);
      return;
    }
    const row = this.savedRow(chatId);
    if (row && row.unreadCount === 0 && row.mentionCount === 0 && row.lastReadAt >= readAt) return;
    const read: PendingRead = { readAt, sentAt: 0 };
    this.pendingReads.set(chatId, read);
    void this.sendRead(chatId, read);
  }

  /** "Clear chat": hides everything up to `seenUntil` (the newest message on this phone) for this person only. */
  public async clearChat(chatId: string, seenUntil: number): Promise<number> {
    const changes: Partial<GroupChatSummary> = { unreadCount: 0, mentionCount: 0, lastMessagePreview: '', clearedAt: seenUntil };
    const { clearedAt } = await this.change({ chatIds: [chatId], changes }, () => groupChatService.call<'clear'>({ action: 'clear', chatId, seenUntil }));
    return clearedAt;
  }

  public async leaveChat(chatId: string): Promise<void> {
    await this.change({ chatIds: [chatId], changes: null }, () => groupChatService.call<'leave'>({ action: 'leave', chatId }));
    void groupChatMessageService.forgetLatest(chatId);
  }

  private sendFailedReads(): void {
    const reads = [...this.failedReads];
    this.failedReads.clear();
    reads.forEach(([chatId, readAt]) => {
      // Another read of this chat is just being sent: look again later.
      if (this.pendingReads.has(chatId)) this.keepFailedRead(chatId, readAt);
      else this.markRead(chatId, readAt);
    });
  }

  private keepFailedRead(chatId: string, readAt: number): void {
    this.failedReads.set(chatId, Math.max(readAt, this.failedReads.get(chatId) ?? 0));
    // In the background the next start sends it.
    if (this.readRetryTimer || !this.unsubscribe || this.readRetries >= READ_RETRIES) return;
    this.readRetryTimer = setTimeout(() => {
      this.readRetryTimer = null;
      this.sendFailedReads();
    }, Math.min(LONGEST_READ_RETRY_MS, READ_RETRY_MS * 2 ** this.readRetries));
    this.readRetries += 1;
  }

  private async sendRead(chatId: string, read: PendingRead): Promise<void> {
    read.sentAt = read.readAt;
    const changes: Partial<GroupChatSummary> = { unreadCount: 0, mentionCount: 0, lastReadAt: read.readAt };
    await this.change({ chatIds: [chatId], changes }, () => groupChatService.call<'mark_read'>({ action: 'mark_read', chatId, readAt: read.sentAt }))
      .then(() => {
        this.readRetries = 0;
        if ((this.failedReads.get(chatId) ?? 0) <= read.sentAt) this.failedReads.delete(chatId);
      }, (error: unknown) => {
        this.logger.warn('GroupChatResourceService', 'markRead:failed', { error: error instanceof Error ? error.message : String(error) });
        if (this.pendingReads.get(chatId) === read && !isGroupChatRefusal(error)) this.keepFailedRead(chatId, read.sentAt);
      });
    await new Promise<void>((resolve) => { setTimeout(resolve, READ_INTERVAL_MS); });
    if (this.pendingReads.get(chatId) !== read) return;
    if (read.readAt > read.sentAt) await this.sendRead(chatId, read);
    else this.pendingReads.delete(chatId);
  }

  /** Shows the change, asks the server, then keeps it (the live row follows a moment later) or puts the rows back. */
  private async change<TResult>(pending: PendingChange, request: () => Promise<TResult>): Promise<TResult> {
    const { userId } = this;
    const activityBefore = new Map(this.savedRows?.map((row) => [row.chatId, row.lastActivityAt]));
    this.pendingChanges.add(pending);
    this.publish(useGroupChatStore.getState().rows.source);
    try {
      const result = await request();
      if (this.userId === userId && this.savedRows) {
        // A chat with a newer message since then already has its newer live row; its unread count must stay.
        const chatIds = this.savedRows.flatMap((row) => (pending.chatIds.includes(row.chatId) && (pending.changes === null || activityBefore.get(row.chatId) === row.lastActivityAt) ? row.chatId : []));
        this.savedRows = applyChange(this.savedRows, { ...pending, chatIds });
        this.scheduleSave();
      }
      return result;
    } finally {
      this.pendingChanges.delete(pending);
      if (this.userId === userId) this.publish(useGroupChatStore.getState().rows.source);
    }
  }

  private publish(source: 'memory' | 'disk' | 'network'): void {
    if (!this.savedRows) return;
    let rows = this.savedRows;
    this.pendingChanges.forEach((pending) => { rows = applyChange(rows, pending); });
    if (this.openChatId) rows = applyChange(rows, { chatIds: [this.openChatId], changes: { unreadCount: 0, mentionCount: 0 } });
    useGroupChatStore.getState().setRows({ data: [...rows].sort(byActivity), status: 'ready', source, updatedAt: Date.now(), isStale: source !== 'network', error: null });
  }

  private async hydrate(userId: string): Promise<void> {
    const { rows, setRows } = useGroupChatStore.getState();
    setRows({ ...rows, status: 'hydrating' });
    const cached = await localCacheService.read<GroupChatSummary[]>(userId, GROUP_CHATS_CACHE, ROWS_CACHE_KEY);
    // The live rows may have arrived first, or the account changed.
    if (this.userId !== userId || this.savedRows || !cached) return;
    // A call that went on when they were saved is probably over; the live rows follow.
    this.savedRows = cached.data.map((row) => ({ ...row, ongoingCall: undefined }));
    this.publish('disk');
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (!this.userId || !this.savedRows) return;
      void localCacheService.write(this.userId, GROUP_CHATS_CACHE, ROWS_CACHE_KEY, this.savedRows, { expiresAt: Date.now() + ROWS_CACHE_TTL_MS });
    }, SAVE_DELAY_MS);
  }
}

export const groupChatResourceService = GroupChatResourceService.getInstance();
