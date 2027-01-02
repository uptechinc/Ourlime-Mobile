/** Related reading and category matching for blogs (no Firebase). Keep in step with the website's /api/blogs&articles/[id]/related. */
import type { BlogCategoryOption, BlogRelatedPost } from '@/lib/types/blog';

export const RELATED_BLOG_LIMIT = 3;

/** Same rule as the website's createCategoryId: lower-case words joined by hyphens. */
function toCategoryId(name: string): string {
  return name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

/** Same-category posts first, then posts sharing a tag, each newest first, without the post itself or repeats. */
export function rankRelatedBlogs(currentId: string, sameCategory: BlogRelatedPost[], sharedTags: BlogRelatedPost[]): BlogRelatedPost[] {
  const seen = new Set([currentId]);
  const newestFirst = (posts: BlogRelatedPost[]) => [...posts].sort((first, second) => second.createdAtMs - first.createdAtMs);
  return [...newestFirst(sameCategory), ...newestFirst(sharedTags)].filter((post) => {
    if (seen.has(post.id)) return false;
    seen.add(post.id);
    return true;
  }).slice(0, RELATED_BLOG_LIMIT);
}

/** Whether a post's stored category (an id, or a name on older posts) is the category picked by its name. */
export function matchesBlogCategory(storedCategory: string, pickedName: string, managed: BlogCategoryOption[]): boolean {
  const picked = pickedName.trim().toLowerCase();
  const stored = storedCategory.trim().toLowerCase();
  if (!stored) return false;
  if (stored === picked || toCategoryId(storedCategory) === toCategoryId(pickedName)) return true;
  return managed.some((category) => category.label.trim().toLowerCase() === picked && category.id.toLowerCase() === stored);
}
