import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import type { Reel } from '@/types/userTypes';

export type LimeMediaLink = { videoUrl: string | null; thumbnailUrl: string | null; expiresAt: number };
type LimeMediaLinksResult = { links: Record<string, LimeMediaLink> };

const BATCH_LIMIT = 30;
/** Refresh a link this long before it expires, so a video never starts on a link about to stop working. */
const REFRESH_MARGIN_MS = 90 * 1000;

/**
 * Limes audit, owner decision 5: Lime videos and thumbnails play from 10-minute signed links made by the
 * getLimeMediaLinks function after it checks the viewer (the website's /api/limes does the same). Links are cached per
 * Lime until shortly before they expire. If the function can't be reached the stored link is kept, until the old
 * long-lived links are switched off.
 */
export class LimeMediaLinkService {
  private static instance: LimeMediaLinkService;
  private readonly cache = new Map<string, LimeMediaLink>();

  public static getInstance(): LimeMediaLinkService {
    if (!LimeMediaLinkService.instance) LimeMediaLinkService.instance = new LimeMediaLinkService();
    return LimeMediaLinkService.instance;
  }

  /** The Limes with their signed links swapped in. Pass force to sign again even if a cached link is still fresh. */
  public async sign(reels: Reel[], force = false): Promise<Reel[]> {
    if (reels.length === 0) return reels;
    await this.load(reels.map((reel) => reel.id), force);
    return reels.map((reel) => this.apply(reel));
  }

  /** Signed links by Lime id, for screens that show Lime files without a Reel (staff screens, link previews). */
  public async linksFor(reelIds: string[]): Promise<Map<string, LimeMediaLink>> {
    await this.load(reelIds, false);
    const now = Date.now();
    return new Map(reelIds.flatMap((id) => {
      const link = this.cache.get(id);
      return link && link.expiresAt > now ? [[id, link] as const] : [];
    }));
  }

  private async load(reelIds: string[], force: boolean): Promise<void> {
    const now = Date.now();
    const due = [...new Set(reelIds)].filter((id) => {
      const cached = this.cache.get(id);
      return force || !cached || cached.expiresAt - now < REFRESH_MARGIN_MS;
    });
    if (due.length > 0) {
      try {
        const callable = httpsCallable<{ reelIds: string[] }, LimeMediaLinksResult>(getFunctions(app), 'getLimeMediaLinks');
        for (let index = 0; index < due.length; index += BATCH_LIMIT) {
          const { data } = await callable({ reelIds: due.slice(index, index + BATCH_LIMIT) });
          Object.entries(data?.links ?? {}).forEach(([id, link]) => this.cache.set(id, link));
        }
      } catch (error) {
        console.warn('[LimeMediaLinkService.load] Error:', error instanceof Error ? error.message : 'Unable to get Lime links.');
      }
    }
  }

  public async signOne(reel: Reel, force = false): Promise<Reel> {
    return (await this.sign([reel], force))[0] ?? reel;
  }

  private apply(reel: Reel): Reel {
    const link = this.cache.get(reel.id);
    if (!link || link.expiresAt <= Date.now()) return reel;
    return {
      ...reel,
      thumbnailUrl: link.thumbnailUrl ?? reel.thumbnailUrl,
      media: { ...reel.media, typeUrl: link.videoUrl ?? reel.media.typeUrl, thumbnailUrl: link.thumbnailUrl ?? reel.media.thumbnailUrl },
      mediaExpiresAt: link.expiresAt,
    };
  }
}

export const limeMediaLinkService = LimeMediaLinkService.getInstance();
