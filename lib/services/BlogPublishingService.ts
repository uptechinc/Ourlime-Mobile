/**
 * Blog publishing rules shared by the blog screens (no Firebase): comment settings, licences, alt text and blog links
 * in feed posts. Keep in step with the website's lib/blogs&articles/blogPublishing.ts.
 */
export type BlogCommentMode = 'open' | 'approval' | 'closed';
export type BlogLicence = 'all_rights_reserved' | 'cc_by' | 'cc_by_sa' | 'cc_by_nc' | 'cc0';
export type BlogCorrectionNote = { note: string; createdAtMs: number };

export const BLOG_COMMENT_MODES: BlogCommentMode[] = ['open', 'approval', 'closed'];
export const BLOG_COMMENT_MODE_LABELS: { [mode in BlogCommentMode]: string } = {
  open: 'Open',
  approval: 'I approve comments first',
  closed: 'Closed',
};
export const BLOG_LICENCES: BlogLicence[] = ['all_rights_reserved', 'cc_by', 'cc_by_sa', 'cc_by_nc', 'cc0'];
/** Directive OL-ENG-01 POL-09: licences an author may choose now; CC BY-NC and CC0 stay readable on older posts only. */
export const BLOG_SELECTABLE_LICENCES: BlogLicence[] = ['all_rights_reserved', 'cc_by', 'cc_by_sa'];
export const BLOG_LICENCE_LABELS: { [licence in BlogLicence]: string } = {
  all_rights_reserved: 'All rights reserved',
  cc_by: 'Creative Commons Attribution (CC BY 4.0)',
  cc_by_sa: 'Creative Commons Attribution-ShareAlike (CC BY-SA 4.0)',
  cc_by_nc: 'Creative Commons Attribution-NonCommercial (CC BY-NC 4.0)',
  cc0: 'Public domain (CC0 1.0)',
};
export const BLOG_LICENCE_URLS: { [licence in BlogLicence]: string | null } = {
  all_rights_reserved: null,
  cc_by: 'https://creativecommons.org/licenses/by/4.0/',
  cc_by_sa: 'https://creativecommons.org/licenses/by-sa/4.0/',
  cc_by_nc: 'https://creativecommons.org/licenses/by-nc/4.0/',
  cc0: 'https://creativecommons.org/publicdomain/zero/1.0/',
};
const RESERVED_BLOG_SLUGS = new Set(['my-posts', 'drafts', 'analytics', 'new', 'sitemap', 'categories', 'api']);
const OURLIME_BLOG_HOSTS = new Set(['ourlime.com', 'www.ourlime.com']);

export class BlogPublishingService {
  private static instance: BlogPublishingService;
  public static getInstance(): BlogPublishingService { return this.instance ??= new BlogPublishingService(); }

  /** Older posts have no setting: comments stay open. */
  public readCommentMode(value: unknown): BlogCommentMode {
    return value === 'approval' || value === 'closed' ? value : 'open';
  }

  public readLicence(value: unknown): BlogLicence {
    return typeof value === 'string' && (BLOG_LICENCES as string[]).includes(value) ? value as BlogLicence : 'all_rights_reserved';
  }

  public readCorrections(value: unknown): BlogCorrectionNote[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry): BlogCorrectionNote[] => {
      if (!entry || typeof entry !== 'object') return [];
      const record = entry as { note?: unknown; createdAtMs?: unknown };
      return typeof record.note === 'string' && typeof record.createdAtMs === 'number' ? [{ note: record.note, createdAtMs: record.createdAtMs }] : [];
    });
  }

  /** True for a value that can be a stored slug (lower-case words joined by single hyphens). */
  public isSlugShaped(value: string): boolean {
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 90;
  }

  /** The reason publishing is blocked for a cover without alt text, or null. */
  public getAltTextProblem(coverImage: string, coverImageAlt: string, content: string): string | null {
    if (coverImage && !coverImageAlt.trim()) return 'Describe the cover image (alt text) before publishing.';
    const missing = (content.match(/<img\b[^>]*>/gi) ?? []).filter((tag) => {
      const match = tag.match(/\balt\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i);
      return !(match ? (match[2] ?? match[3] ?? match[4] ?? '') : '').trim();
    }).length;
    return missing > 0 ? 'Every image in the post needs alt text before publishing.' : null;
  }

  /** The slug or id of the first Ourlime blog linked in a feed post's text, or null. */
  public findLinkedBlogKey(text: string): string | null {
    const urls = text.match(/https?:\/\/[^\s<>"']+/g) ?? [];
    for (const raw of urls) {
      try {
        const url = new URL(raw.replace(/[),.!?]+$/, ''));
        if (!OURLIME_BLOG_HOSTS.has(url.hostname.toLowerCase())) continue;
        const match = url.pathname.match(/^\/blogs\/([^/]+)\/?$/);
        if (!match) continue;
        const key = decodeURIComponent(match[1]);
        if (!RESERVED_BLOG_SLUGS.has(key) && /^[A-Za-z0-9_-]{1,120}$/.test(key)) return key;
      } catch {
        continue;
      }
    }
    return null;
  }
}

export const blogPublishingService = BlogPublishingService.getInstance();
