/** Which comments and replies are part of a Lime's comment total. Same rules as the website's commentCounts.ts. */

type StoredComment = { contentType?: unknown; content?: unknown };

/**
 * Older app versions did not add their Lime comments to the total: those have the text in `content` too and no content
 * type. A Lime comment that is counted is saved without `content`.
 */
export const isCountedLimeComment = (comment: StoredComment): boolean => comment.contentType === 'reel' || comment.content === undefined;

/** A reply is counted only under a comment that is, and is then saved without `content`. */
export const isCountedLimeReply = (comment: StoredComment, reply: Pick<StoredComment, 'content'>): boolean =>
  isCountedLimeComment(comment) && reply.content === undefined;
