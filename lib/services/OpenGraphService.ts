import { linkPreviewDataService } from '@/lib/services/LinkPreviewDataService';
import { decodeHtmlEntities } from '@/lib/utils/htmlUtils';

/** Page titles arrive HTML-encoded, sometimes twice (Instagram sends "&amp;#064;"), so decode until nothing changes. */
const decodePreviewText = (value: string | undefined): string | undefined => {
  if (!value) return value;
  let decoded = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = decodeHtmlEntities(decoded);
    if (next === decoded) break;
    decoded = next;
  }
  return decoded.trim() || undefined;
};

export type OurlimeLinkPreviewKind =
  | 'profile'
  | 'post'
  | 'community'
  | 'lime'
  | 'event'
  | 'job'
  | 'market-product'
  | 'blog';

export type SharedPostPrimaryMedia = {
  kind: 'image' | 'video';
  url: string;
  thumbnailUrl?: string;
  displayOrder: number;
};

export type SharedPostYouTube = { videoId: string; url: string; thumbnailUrl: string };
export type SharedPostLocation = { name: string; address?: string; latitude?: number; longitude?: number; url?: string };
export type SharedPostPollSummary = { options: string[]; totalVotes: number; ended: boolean };
export type SharedPostEventSummary = { startDate?: string; endDate?: string; category?: string };
export type SharedPostPresentation = {
  subtype: 'regular' | 'poll' | 'event';
  excerpt: string;
  primaryMedia?: SharedPostPrimaryMedia;
  imageCount: number;
  videoCount: number;
  youtube?: SharedPostYouTube;
  location?: SharedPostLocation;
  poll?: SharedPostPollSummary;
  event?: SharedPostEventSummary;
};

export type OurlimeLinkPreviewEntity = {
  kind: OurlimeLinkPreviewKind;
  id: string;
  path: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  creatorDisplayName?: string;
  creatorUsername?: string;
  creatorImageUrl?: string;
  post?: SharedPostPresentation;
  unavailable?: boolean;
  unavailableReason?: 'deleted' | 'admin_taken_down' | 'unavailable';
};

export type LinkPreviewData = {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  domain?: string;
  entity?: OurlimeLinkPreviewEntity;
};

const MAX_CACHE_ENTRIES = 100;

const URL_PATTERN = /https?:\/\/[^\s<]+/gi;
const TRAILING_PUNCTUATION = /[),.!?;:\]}]+$/;

export function findFirstUrl(text: string): string | null {
  const match = text.match(URL_PATTERN)?.[0];
  if (!match) return null;
  return match.replace(TRAILING_PUNCTUATION, '');
}

export function extractDomain(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * OpenGraphService — Client-side link preview parser for React Native.
 * Parses YouTube oEmbed, X/Twitter oEmbed, and HTML OpenGraph meta tags.
 */
const LIME_PREVIEW_LIFETIME_MS = 8 * 60 * 1000;

export class OpenGraphService {
  private static instance: OpenGraphService;
  private readonly cache = new Map<string, LinkPreviewData | null>();
  private readonly pending = new Map<string, Promise<LinkPreviewData | null>>();
  private readonly cachedAt = new Map<string, number>();

  private constructor() {}

  public static getInstance(): OpenGraphService {
    if (!OpenGraphService.instance) {
      OpenGraphService.instance = new OpenGraphService();
    }
    return OpenGraphService.instance;
  }

  public async fetchPreview(url: string): Promise<LinkPreviewData | null> {
    const cleanUrl = url.trim();
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      return null;
    }

    if (this.cache.has(cleanUrl)) {
      const cached = this.cache.get(cleanUrl) ?? null;
      // A Lime preview carries 10-minute signed links (LimeMediaLinkService), so it is fetched again before they expire.
      const expired = cached?.entity?.kind === 'lime' && Date.now() - (this.cachedAt.get(cleanUrl) ?? 0) > LIME_PREVIEW_LIFETIME_MS;
      if (!expired && !this.isIncompleteMediaPreview(cached, cleanUrl)) {
        this.cache.delete(cleanUrl);
        this.cache.set(cleanUrl, cached);
        return cached;
      }
      this.cache.delete(cleanUrl);
    }
    const pendingPreview = this.pending.get(cleanUrl);
    if (pendingPreview) return pendingPreview;

    const fetchOperation = async (): Promise<LinkPreviewData | null> => {
      try {
        const data = await this.doFetch(cleanUrl);
        if (!this.isIncompleteMediaPreview(data, cleanUrl)) {
          this.cache.set(cleanUrl, data);
          this.cachedAt.set(cleanUrl, Date.now());
          this.trimCache();
        }
        return data;
      } catch (e) {
        console.warn('[OpenGraphService] Error fetching preview:', e);
        return null;
      } finally {
        this.pending.delete(cleanUrl);
      }
    };

    const promise = fetchOperation();
    this.pending.set(cleanUrl, promise);
    return promise;
  }

  public clearMemoryCache(): void {
    this.cache.clear();
    this.pending.clear();
  }

  private trimCache(): void {
    while (this.cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (typeof oldestKey !== 'string') return;
      this.cache.delete(oldestKey);
      this.cachedAt.delete(oldestKey);
    }
  }

  private isIncompleteMediaPreview(preview: LinkPreviewData | null, sourceUrl: string): boolean {
    if (!preview) return true;
    const kind = preview.entity?.kind;
    if (kind === 'post') return !preview.entity?.post;
    try {
      const parsed = new URL(sourceUrl);
      const root = parsed.pathname.split('/').filter(Boolean)[0]?.toLowerCase();
      if (this.isOurlimeUrl(sourceUrl) && (root === 'post' || root === 'posts')) return !preview.entity?.post;
    } catch {
      return false;
    }
    return kind === 'lime' && !preview.entity?.thumbnailUrl && !preview.image;
  }

  private async doFetch(url: string): Promise<LinkPreviewData | null> {
    const domain = extractDomain(url);

    if (this.isOurlimeUrl(url)) {
      try {
        const preview = await linkPreviewDataService.getLinkPreview(url);
        if (preview?.entity) {
          return {
            url: preview.url,
            title: preview.title,
            description: preview.description,
            image: preview.imageUrl,
            siteName: preview.siteName,
            domain,
            entity: preview.entity,
          };
        }
      } catch (error: unknown) {
        console.error('[OpenGraphService.doFetch] Error:', error instanceof Error ? error.message : 'Ourlime preview unavailable');
      }
      return { url, domain, siteName: 'Ourlime' };
    }

    // 1. YouTube oEmbed
    if (domain.includes('youtube.com') || domain.includes('youtu.be')) {
      try {
        const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
        if (res.ok) {
          const data = await res.json();
          return {
            url,
            title: data.title,
            description: data.author_name ? `By ${data.author_name}` : undefined,
            image: data.thumbnail_url,
            siteName: 'YouTube',
            domain: 'youtube.com',
          };
        }
      } catch {}
    }

    // 2. Twitter / X oEmbed
    if (domain.includes('twitter.com') || domain.includes('x.com')) {
      try {
        const res = await fetch(`https://publish.twitter.com/oembed?url=${encodeURIComponent(url)}`);
        if (res.ok) {
          const data = await res.json();
          return {
            url,
            title: data.author_name ? `${data.author_name} on X` : 'X Post',
            description: data.html ? data.html.replace(/<[^>]+>/g, '').slice(0, 160) : undefined,
            siteName: 'X (formerly Twitter)',
            domain: 'x.com',
          };
        }
      } catch {}
    }

    // 3. General OpenGraph HTML meta tag parser
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);

      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uinform.client.php)',
        },
      });
      clearTimeout(timeout);

      if (!response.ok) return { url, domain };

      const html = await response.text();

      const getMeta = (property: string): string | undefined => {
        const regex1 = new RegExp(`<meta[^>]*property=["']${property}["'][^>]*content=["']([^"']+)["']`, 'i');
        const regex2 = new RegExp(`<meta[^>]*content=["']([^"']+)["'][^>]*property=["']${property}["']`, 'i');
        const regex3 = new RegExp(`<meta[^>]*name=["']${property}["'][^>]*content=["']([^"']+)["']`, 'i');
        const match = html.match(regex1) || html.match(regex2) || html.match(regex3);
        return match ? match[1] : undefined;
      };

      const getTitle = (): string | undefined => {
        const ogTitle = getMeta('og:title') || getMeta('twitter:title');
        if (ogTitle) return ogTitle;
        const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        return titleMatch ? titleMatch[1].trim() : undefined;
      };

      const title = getTitle();
      const image = getMeta('og:image') || getMeta('twitter:image') || getMeta('og:image:secure_url');
      const description = getMeta('og:description') || getMeta('twitter:description') || getMeta('description');
      const siteName = getMeta('og:site_name') || domain;

      return {
        url,
        title: decodePreviewText(title),
        description: decodePreviewText(description),
        image: image ? decodeHtmlEntities(image) : image,
        siteName: decodePreviewText(siteName) ?? domain,
        domain,
      };
    } catch {
      return { url, domain };
    }
  }

  private isOurlimeUrl(value: string): boolean {
    try {
      const parsed = new URL(value);
      const hostname = parsed.hostname.toLowerCase();
      // Links shared from a development server stay in chat history; resolve them like ourlime.com links.
      const isPrivateDevelopmentHost = hostname === 'localhost'
        || hostname === '127.0.0.1'
        || /^10\./.test(hostname)
        || /^192\.168\./.test(hostname)
        || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
      return hostname === 'ourlime.com'
        || hostname === 'www.ourlime.com'
        || isPrivateDevelopmentHost;
    } catch {
      return false;
    }
  }
}

export const openGraphService = OpenGraphService.getInstance();
