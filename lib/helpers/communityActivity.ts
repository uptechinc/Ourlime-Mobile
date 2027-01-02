import type { CommunityActivityItem } from '@/lib/types/community';

/** The activity list with older items added, newest first and each item once. */
export function addOlderActivity(current: readonly CommunityActivityItem[], older: readonly CommunityActivityItem[]): CommunityActivityItem[] {
  const keyOf = (item: CommunityActivityItem): string => `${item.type}-${item.id}`;
  const known = new Set(current.map(keyOf));
  return [...current, ...older.filter((item) => !known.has(keyOf(item)))].sort((first, second) => second.createdAt.localeCompare(first.createdAt));
}

/**
 * What can be shown in the right order. Events and polls are all loaded but posts come in pages, so while older posts
 * are still to come, nothing older than the last loaded post is shown: posts that belong above it would be missing.
 */
export function activityInOrder(activities: readonly CommunityActivityItem[], hasMorePosts: boolean): CommunityActivityItem[] {
  const oldestPost = hasMorePosts ? activities.filter((item) => item.type === 'post').at(-1) : undefined;
  return oldestPost ? activities.filter((item) => item.createdAt >= oldestPost.createdAt) : [...activities];
}
