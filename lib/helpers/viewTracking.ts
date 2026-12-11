/**
 * Instagram-style view reporting. Components call `track` when a member has actually seen something (a post at least
 * half on screen for a second, a Lime that played for a second). Sightings are batched and sent to the recordViews
 * function, which decides what counts (never the author, the same member again only after 30 minutes).
 * Same as the website's lib/views/viewTracking.ts; lib/services/ViewTracker.ts sends to the recordViews function.
 */
export type ViewKind = 'post' | 'lime';
export type ViewItem = { kind: ViewKind; id: string };

/** Matches the server's repeat window, so a sighting the server would ignore is not sent at all. */
export const VIEW_REPEAT_WINDOW_MS = 30 * 60 * 1000;
export const VIEW_FLUSH_DELAY_MS = 5000;
const MAX_ITEMS_PER_CALL = 50;

type Sender = (items: ViewItem[]) => Promise<unknown>;

export class ViewTracker {
    private readonly sentAt = new Map<string, number>();
    private queue: ViewItem[] = [];
    private timer: ReturnType<typeof setTimeout> | null = null;

    constructor(private readonly send: Sender, private readonly now: () => number = Date.now) {}

    /** Queues a sighting unless the same item was reported within the repeat window. Returns whether it was queued. */
    public track(kind: ViewKind, id: string): boolean {
        if (!id) return false;
        const key = `${kind}:${id}`;
        const last = this.sentAt.get(key);
        const now = this.now();
        if (last !== undefined && now - last < VIEW_REPEAT_WINDOW_MS) return false;
        this.sentAt.set(key, now);
        this.queue.push({ kind, id });
        if (this.queue.length >= MAX_ITEMS_PER_CALL) void this.flush();
        else if (!this.timer) this.timer = setTimeout(() => void this.flush(), VIEW_FLUSH_DELAY_MS);
        return true;
    }

    /** Sends everything queued. A failed batch is dropped: a missed view is better than a retried double count. */
    public async flush(): Promise<void> {
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
        while (this.queue.length) {
            const batch = this.queue.splice(0, MAX_ITEMS_PER_CALL);
            try {
                await this.send(batch);
            } catch (error) {
                console.error('[ViewTracker.flush] Error:', error);
            }
        }
    }

    public pending(): number {
        return this.queue.length;
    }
}

/** 1234 → "1.2K", 2500000 → "2.5M"; whole numbers below 1000. */
export function formatCompactCount(value: number | null | undefined): string {
    const count = typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    const scaled = (divisor: number, suffix: string) => {
        const amount = count / divisor;
        const text = amount >= 100 ? Math.floor(amount).toString() : (Math.floor(amount * 10) / 10).toString();
        return `${text}${suffix}`;
    };
    if (count >= 1_000_000_000) return scaled(1_000_000_000, 'B');
    if (count >= 1_000_000) return scaled(1_000_000, 'M');
    if (count >= 1_000) return scaled(1_000, 'K');
    return count.toString();
}
