type FeedPostWithMedia = { id: string; media?: { type: string }[] };

/** Where a post's media sits in the window, in points. */
export type MediaFrame = { postId: string; top: number; height: number };

/** A video must show at least this much of itself to play. */
export const MIN_VISIBLE_FRACTION = 0.6;

export const hasVideo = (post: FeedPostWithMedia): boolean => post.media?.some((mediaItem) => mediaItem.type === 'video') === true;

/** The post that plays in the feed: the first visible one with a video, else the first visible one. */
export function pickActivePostId(visiblePosts: FeedPostWithMedia[]): string | null {
  return (visiblePosts.find(hasVideo) ?? visiblePosts[0])?.id ?? null;
}

/**
 * The active post after the feed or its filter changed. The list reports visible rows only when they change, so a
 * missing or outdated choice is made again from the rows it reported last.
 */
export function resolveActivePostId(activePostId: string | null, lastVisiblePostIds: string[], posts: FeedPostWithMedia[]): string | null {
  if (activePostId && posts.some((post) => post.id === activePostId)) return activePostId;
  const visiblePosts = lastVisiblePostIds.flatMap((postId) => posts.find((post) => post.id === postId) ?? []);
  return pickActivePostId(visiblePosts);
}

/** The one post whose media is on screen enough to play. The playing post keeps its turn while it still qualifies. */
export function pickOnScreenPostId(frames: MediaFrame[], screenTop: number, screenBottom: number, playingPostId: string | null): string | null {
  const visible = frames
    .map((frame) => ({
      postId: frame.postId,
      top: frame.top,
      fraction: frame.height > 0
        ? Math.max(0, Math.min(frame.top + frame.height, screenBottom) - Math.max(frame.top, screenTop)) / frame.height
        : 0,
    }))
    .filter((frame) => frame.fraction >= MIN_VISIBLE_FRACTION);
  if (visible.some((frame) => frame.postId === playingPostId)) return playingPostId;
  visible.sort((first, second) => second.fraction - first.fraction || first.top - second.top);
  return visible[0]?.postId ?? null;
}
