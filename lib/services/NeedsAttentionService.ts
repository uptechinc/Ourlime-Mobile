import { appServerService } from '@/lib/services/AppServerService';
import { localDayKey, needsAttentionSections, type NeedsAttentionSection } from '@/lib/helpers/needsAttentionLinks';
import type { NeedsAttentionInput, NeedsAttentionSummary } from '@/lib/types/needsAttention';
import { withCleanup } from '@/lib/utils/withCleanup';

/** How long a summary is reused when Home's feed scrolls the section away and back, or the tab is reopened. */
const CACHE_MS = 2 * 60 * 1000;

type CachedSummary = { userId: string; day: string; at: number; sections: NeedsAttentionSection[] };

/**
 * The signed-in person's Needs attention summary (callable getNeedsAttention, shared with the website home). Read only;
 * one request at a time per account, reused for a short while so feed virtualisation does not refetch it.
 */
export class NeedsAttentionService {
  private static instance: NeedsAttentionService;
  private cached: CachedSummary | null = null;
  private inFlight: { key: string; request: Promise<NeedsAttentionSection[]> } | null = null;

  private constructor() {}

  public static getInstance(): NeedsAttentionService {
    if (!NeedsAttentionService.instance) NeedsAttentionService.instance = new NeedsAttentionService();
    return NeedsAttentionService.instance;
  }

  /** Sections already loaded for this account today and still fresh, or null. */
  public peek(userId: string): NeedsAttentionSection[] | null {
    const cached = this.cached;
    return cached && cached.userId === userId && cached.day === localDayKey() && Date.now() - cached.at < CACHE_MS ? cached.sections : null;
  }

  public load(userId: string, force = false): Promise<NeedsAttentionSection[]> {
    const fresh = force ? null : this.peek(userId);
    if (fresh) return Promise.resolve(fresh);
    const day = localDayKey();
    const key = `${userId}:${day}`;
    if (this.inFlight?.key === key) return this.inFlight.request;
    const request = withCleanup(appServerService.call<NeedsAttentionSummary>('getNeedsAttention', { today: day } satisfies NeedsAttentionInput, 20_000)
      .then((summary) => {
        const sections = needsAttentionSections(summary);
        this.cached = { userId, day, at: Date.now(), sections };
        return sections;
      }), () => { if (this.inFlight?.key === key) this.inFlight = null; });
    this.inFlight = { key, request };
    return request;
  }

  public clear(): void {
    this.cached = null;
    this.inFlight = null;
  }
}

export const needsAttentionService = NeedsAttentionService.getInstance();
