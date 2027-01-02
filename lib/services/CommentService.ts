import { FirebaseError } from 'firebase/app';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebaseConfig';
import { isCountedLimeComment, isCountedLimeReply } from '@/lib/helpers/limeCommentCounts';
import { settleAll } from '@/lib/utils/settleAll';
import { accountLifecycleVisibilityService } from './AccountLifecycleVisibilityService';
import { DiagnosticLogService } from './DiagnosticLogService';
import { mentionNotificationService } from './MentionNotificationService';
import { postCounterService } from './PostCounterService';

export type CommentMediaAsset = {
  id: string;
  name: string;
  imageUrl: string;
  type: 'sticker' | 'gif';
};

export type CommentAuthor = {
  id: string;
  firstName: string;
  lastName: string;
  userName: string;
  profileImage?: string | null;
};

export type PostComment = {
  id: string;
  content: string;
  createdAtMs: number;
  editedAtMs?: number | null;
  likeCount: number;
  replyCount: number;
  isLiked: boolean;
  /** The post's author likes this comment. */
  creatorLiked?: boolean;
  author: CommentAuthor;
  sticker?: CommentMediaAsset | null;
};

export type PostReply = {
  id: string;
  content: string;
  createdAtMs: number;
  editedAtMs?: number | null;
  likeCount: number;
  isLiked: boolean;
  parentReplyId?: string | null;
  replyToUserName?: string | null;
  author: CommentAuthor;
  sticker?: CommentMediaAsset | null;
  /** Part of the post's comment total: only replies on Limes are. */
  isCounted?: boolean;
};

export type CommentPage<TItem> = {
  items: TItem[];
  hasMore: boolean;
  nextCursor: number | null;
};

export type CommentFocusTarget = {
  rootCommentId?: string;
  commentId?: string;
  replyId?: string;
};

export type CommentFocusResult = {
  rootComment: PostComment;
  replies: PostReply[];
  targetId: string;
  truncated: boolean;
};

type PaginatedApiResponse<TItem> = {
  success: boolean;
  data?: TItem[];
  error?: string;
  pagination?: { hasMore?: boolean; nextCursor?: number | null };
};

/** Removed or hidden by moderation, or its author's account is hidden: the website's comment routes leave the same ones out. */
const isHiddenByModeration = (data: DocumentData): boolean =>
  data.childSafetyHidden === true
  || data.isHidden === true
  || data.isDeleted === true
  || data.status === 'deleted'
  || data.moderationVisibility === 'hidden'
  || accountLifecycleVisibilityService.isHidden(data);

export class CommentService {
  private static instance: CommentService;
  private readonly logger = DiagnosticLogService.getInstance();

  private constructor() {}

  public static getInstance(): CommentService {
    if (!CommentService.instance) CommentService.instance = new CommentService();
    return CommentService.instance;
  }

  public async fetchComments(postId: string, cursor?: number | null, creatorId?: string): Promise<CommentPage<PostComment>> {
    return this.fetchCommentsFromFirestore(postId, cursor, creatorId);
  }

  public async fetchReplies(commentId: string, cursor?: number | null): Promise<CommentPage<PostReply>> {
    return this.fetchRepliesFromFirestore(commentId, cursor);
  }

  public async fetchCommentFocus(postId: string, target: CommentFocusTarget, creatorId?: string): Promise<CommentFocusResult> {
    const rootCommentId = target.rootCommentId || target.commentId;
    if (!rootCommentId) throw new Error('A comment target is required');
    const rootDoc = await getDoc(doc(db, 'feedsPostComments', rootCommentId));
    if (!rootDoc.exists()) throw new Error('Root comment not found');
    const rootData = rootDoc.data();
    if (isHiddenByModeration(rootData)) throw new Error('This comment was removed');
    const viewerId = auth.currentUser?.uid ?? '';
    const [author, like, creatorLiked, repliesPage] = await Promise.all([
      this.getAuthor(typeof rootData.userId === 'string' ? rootData.userId : ''),
      viewerId ? getDoc(doc(db, 'feedsPostCommentLikes', `comment_${rootDoc.id}_${viewerId}`)) : null,
      this.isCommentLikedBy(rootDoc.id, creatorId),
      this.fetchRepliesFromFirestore(rootCommentId),
    ]);
    const rootComment: PostComment = {
      id: rootDoc.id,
      content: typeof rootData.comment === 'string' ? rootData.comment : '',
      createdAtMs: this.toMillis(rootData.createdAt),
      editedAtMs: rootData.editedAt ? this.toMillis(rootData.editedAt) : null,
      likeCount: typeof rootData.likeCount === 'number' ? rootData.likeCount : 0,
      replyCount: typeof rootData.replyCount === 'number' ? rootData.replyCount : 0,
      isLiked: like?.exists() === true,
      creatorLiked,
      author,
      sticker: this.readCommentMedia(rootData.sticker),
    };
    return {
      rootComment,
      replies: repliesPage.items,
      targetId: target.replyId || target.commentId || rootCommentId,
      truncated: repliesPage.hasMore,
    };
  }

  public async createComment(postId: string, content: string, sticker?: CommentMediaAsset): Promise<PostComment> {
    const normalizedContent = content.trim();
    if (!normalizedContent && !sticker) throw new Error('Add text, an emoji, a sticker, or a GIF to your comment');
    const currentUserId = auth.currentUser?.uid;
    if (!currentUserId) throw new Error('You must be signed in to comment');
    const validatedContent = normalizedContent ? this.validateContent(normalizedContent, 'Comment') : '';

    const fields = {
      feedsPostId: postId,
      userId: currentUserId,
      comment: validatedContent,
      createdAt: serverTimestamp(),
      likeCount: 0,
      replyCount: 0,
      sticker: sticker ?? null,
    };
    const commentRef = doc(collection(db, 'feedsPostComments'));
    if (await postCounterService.isLime(postId)) {
      await this.saveOnLime(postId, commentRef, fields, validatedContent);
    } else {
      await setDoc(commentRef, { ...fields, content: validatedContent });
      await postCounterService.adjust(postId, 'commentCount', 1);
    }
    // Friends named with @ are told (server side); never blocks the comment.
    void mentionNotificationService.notify('comment', commentRef.id, validatedContent);

    const author = await this.getAuthor(currentUserId);
    this.logger.success('CommentService', 'create-comment', { postId, commentId: commentRef.id });
    return {
      id: commentRef.id,
      content: validatedContent,
      createdAtMs: Date.now(),
      editedAtMs: null,
      likeCount: 0,
      replyCount: 0,
      isLiked: false,
      author,
      sticker: sticker ?? null,
    };
  }

  public async createReply(input: {
    commentId: string;
    content: string;
    parentReplyId?: string | null;
    replyToUserName?: string | null;
    sticker?: CommentMediaAsset;
  }): Promise<PostReply> {
    const normalizedContent = input.content.trim();
    if (!normalizedContent && !input.sticker) throw new Error('Add text, an emoji, a sticker, or a GIF to your reply');
    const currentUserId = auth.currentUser?.uid;
    if (!currentUserId) throw new Error('You must be signed in to reply');
    const validatedContent = normalizedContent ? this.validateContent(normalizedContent, 'Reply') : '';

    const fields = {
      feedsPostCommentId: input.commentId,
      userId: currentUserId,
      reply: validatedContent,
      parentReplyId: input.parentReplyId ?? null,
      replyToUserName: input.replyToUserName ?? null,
      sticker: input.sticker ?? null,
      createdAt: serverTimestamp(),
      likeCount: 0,
    };
    const replyRef = doc(collection(db, 'feedsPostCommentsReplies'));
    const comment = await this.readLimeComment(input.commentId);
    let isCounted = false;
    if (comment && isCountedLimeComment(comment.data)) isCounted = await this.saveOnLime(comment.limeId, replyRef, fields, validatedContent);
    else await setDoc(replyRef, { ...fields, content: validatedContent });

    await updateDoc(doc(db, 'feedsPostComments', input.commentId), {
      replyCount: increment(1),
    }).catch(() => {});

    void mentionNotificationService.notify('reply', replyRef.id, validatedContent);

    const author = await this.getAuthor(currentUserId);
    this.logger.success('CommentService', 'create-reply', { commentId: input.commentId, replyId: replyRef.id });
    return {
      id: replyRef.id,
      content: validatedContent,
      createdAtMs: Date.now(),
      editedAtMs: null,
      likeCount: 0,
      isLiked: false,
      parentReplyId: input.parentReplyId ?? null,
      replyToUserName: input.replyToUserName ?? null,
      author,
      sticker: input.sticker ?? null,
      isCounted,
    };
  }

  public async editComment(postId: string, commentId: string, content: string): Promise<number> {
    const validatedContent = this.validateContent(content, 'Comment');
    const reference = doc(db, 'feedsPostComments', commentId);
    await updateDoc(reference, {
      comment: validatedContent,
      ...(await this.hasContentField(reference) ? { content: validatedContent } : {}),
      editedAt: serverTimestamp(),
    });
    return Date.now();
  }

  public async editReply(rootCommentId: string, replyId: string, content: string): Promise<number> {
    const validatedContent = this.validateContent(content, 'Reply');
    const reference = doc(db, 'feedsPostCommentsReplies', replyId);
    await updateDoc(reference, {
      reply: validatedContent,
      ...(await this.hasContentField(reference) ? { content: validatedContent } : {}),
      editedAt: serverTimestamp(),
    });
    return Date.now();
  }

  /** Resolves to how much the post's comment total went down. */
  public async deleteComment(postId: string, commentId: string): Promise<number> {
    const commentRef = doc(db, 'feedsPostComments', commentId);
    const comment = await this.readLimeComment(commentId);
    // Its replies go with it, so none are left behind without a comment.
    const replies = await getDocs(query(collection(db, 'feedsPostCommentsReplies'), where('feedsPostCommentId', '==', commentId)));
    if (!comment) {
      await settleAll(replies.docs.map((reply) => deleteDoc(reply.ref)));
      await deleteDoc(commentRef);
      await postCounterService.adjust(postId, 'commentCount', -1);
      return 1;
    }
    const counted = replies.docs.filter((reply) => isCountedLimeReply(comment.data, reply.data()));
    await settleAll(replies.docs.filter((reply) => !counted.includes(reply)).map((reply) => deleteDoc(reply.ref)));
    // One after the other: the rules let a Lime's total change by one at a time.
    for (const reply of counted) await this.deleteFromLime(comment.limeId, reply.ref);
    if (!isCountedLimeComment(comment.data)) {
      await deleteDoc(commentRef);
      return 0;
    }
    await this.deleteFromLime(comment.limeId, commentRef);
    return counted.length + 1;
  }

  /** Resolves to how much the post's comment total went down. */
  public async deleteReply(commentId: string, replyId: string): Promise<number> {
    const replyRef = doc(db, 'feedsPostCommentsReplies', replyId);
    const comment = await this.readLimeComment(commentId);
    const reply = comment ? await getDoc(replyRef) : null;
    const isCounted = Boolean(comment && reply?.exists() && isCountedLimeReply(comment.data, reply.data()));
    if (comment && isCounted) await this.deleteFromLime(comment.limeId, replyRef);
    else await deleteDoc(replyRef);
    await updateDoc(doc(db, 'feedsPostComments', commentId), {
      replyCount: increment(-1),
    }).catch(() => {});
    return isCounted ? 1 : 0;
  }

  public async toggleLike(targetType: 'comment' | 'reply', targetId: string): Promise<boolean> {
    const currentUserId = auth.currentUser?.uid;
    if (!currentUserId) throw new Error('You must be signed in to like');
    const likeDocId = `${targetType}_${targetId}_${currentUserId}`;
    const likeRef = doc(db, 'feedsPostCommentLikes', likeDocId);
    const existingSnap = await getDoc(likeRef);
    const isAlreadyLiked = existingSnap.exists();
    const targetCollection = targetType === 'comment' ? 'feedsPostComments' : 'feedsPostCommentsReplies';
    const targetDocRef = doc(db, targetCollection, targetId);

    if (isAlreadyLiked) {
      await deleteDoc(likeRef);
      await updateDoc(targetDocRef, { likeCount: increment(-1) }).catch(() => {});
      return false;
    } else {
      await setDoc(likeRef, {
        [targetType === 'comment' ? 'feedsPostCommentId' : 'replyId']: targetId,
        userId: currentUserId,
        createdAt: serverTimestamp(),
      });
      await updateDoc(targetDocRef, { likeCount: increment(1) }).catch(() => {});
      return true;
    }
  }

  /** The comment when it is on a Lime, otherwise null. */
  private async readLimeComment(commentId: string): Promise<{ limeId: string; data: DocumentData } | null> {
    const data = (await getDoc(doc(db, 'feedsPostComments', commentId))).data();
    const limeId = typeof data?.feedsPostId === 'string' ? data.feedsPostId : '';
    return data && limeId && await postCounterService.isLime(limeId) ? { limeId, data } : null;
  }

  /**
   * Saves a comment or reply on a Lime together with the Lime's total. Without `content` it is known to be counted
   * (limeCommentCounts). Resolves to false when the total could not be changed and it was saved uncounted.
   */
  private async saveOnLime(limeId: string, reference: DocumentReference, fields: DocumentData, content: string): Promise<boolean> {
    try {
      const batch = writeBatch(db);
      batch.set(reference, fields);
      batch.update(doc(db, 'reels', limeId), { 'stats.comments': increment(1) });
      await batch.commit();
      return true;
    } catch (error: unknown) {
      if (!(error instanceof FirebaseError) || error.code !== 'permission-denied') throw error;
      await setDoc(reference, { ...fields, content });
      return false;
    }
  }

  /** Deletes a counted comment or reply together with its part of the Lime's total, which never goes below zero. */
  private async deleteFromLime(limeId: string, reference: DocumentReference): Promise<void> {
    const limeRef = doc(db, 'reels', limeId);
    const total = Number((await getDoc(limeRef)).data()?.stats?.comments ?? 0);
    const batch = writeBatch(db);
    batch.delete(reference);
    if (total > 0) batch.update(limeRef, { 'stats.comments': increment(-1) });
    await batch.commit();
  }

  /** Only what was saved with `content` keeps it: without it, a comment or reply counts in the total (limeCommentCounts). */
  private async hasContentField(reference: DocumentReference): Promise<boolean> {
    return (await getDoc(reference)).data()?.content !== undefined;
  }

  private async fetchCommentsFromFirestore(postId: string, cursor?: number | null, creatorId?: string): Promise<CommentPage<PostComment>> {
    const viewerId = auth.currentUser?.uid ?? '';
    const snapshot = await getDocs(query(collection(db, 'feedsPostComments'), where('feedsPostId', '==', postId)));
    const sorted = snapshot.docs
      .filter((document) => !isHiddenByModeration(document.data()) && (!cursor || this.toMillis(document.data().createdAt) < cursor))
      .sort((left, right) => this.toMillis(right.data().createdAt) - this.toMillis(left.data().createdAt));
    const pageDocuments = sorted.slice(0, 20);
    const items = await Promise.all(pageDocuments.map(async (document): Promise<PostComment> => {
      const data = document.data();
      const [author, like, creatorLiked] = await Promise.all([
        this.getAuthor(typeof data.userId === 'string' ? data.userId : ''),
        viewerId ? getDoc(doc(db, 'feedsPostCommentLikes', `comment_${document.id}_${viewerId}`)) : null,
        this.isCommentLikedBy(document.id, creatorId),
      ]);
      return {
        id: document.id,
        content: typeof data.comment === 'string' ? data.comment : '',
        createdAtMs: this.toMillis(data.createdAt),
        editedAtMs: data.editedAt ? this.toMillis(data.editedAt) : null,
        likeCount: typeof data.likeCount === 'number' ? data.likeCount : 0,
        replyCount: typeof data.replyCount === 'number' ? data.replyCount : 0,
        isLiked: like?.exists() === true,
        creatorLiked,
        author,
        sticker: this.readCommentMedia(data.sticker),
      };
    }));
    return { items, hasMore: sorted.length > 20, nextCursor: sorted.length > 20 ? items.at(-1)?.createdAtMs ?? null : null };
  }

  private async fetchRepliesFromFirestore(commentId: string, cursor?: number | null): Promise<CommentPage<PostReply>> {
    const viewerId = auth.currentUser?.uid ?? '';
    const snapshot = await getDocs(query(collection(db, 'feedsPostCommentsReplies'), where('feedsPostCommentId', '==', commentId)));
    const sorted = snapshot.docs
      .filter((document) => !isHiddenByModeration(document.data()) && (!cursor || this.toMillis(document.data().createdAt) > cursor))
      .sort((left, right) => this.toMillis(left.data().createdAt) - this.toMillis(right.data().createdAt));
    const pageDocuments = sorted.slice(0, 20);
    const items = await Promise.all(pageDocuments.map(async (document): Promise<PostReply> => {
      const data = document.data();
      const [author, like] = await Promise.all([
        this.getAuthor(typeof data.userId === 'string' ? data.userId : ''),
        viewerId ? getDoc(doc(db, 'feedsPostCommentLikes', `reply_${document.id}_${viewerId}`)) : null,
      ]);
      return {
        id: document.id,
        content: typeof data.reply === 'string' ? data.reply : '',
        createdAtMs: this.toMillis(data.createdAt),
        editedAtMs: data.editedAt ? this.toMillis(data.editedAt) : null,
        likeCount: typeof data.likeCount === 'number' ? data.likeCount : 0,
        isLiked: like?.exists() === true,
        parentReplyId: typeof data.parentReplyId === 'string' ? data.parentReplyId : null,
        replyToUserName: typeof data.replyToUserName === 'string' ? data.replyToUserName : null,
        author,
        sticker: this.readCommentMedia(data.sticker),
      };
    }));
    return { items, hasMore: sorted.length > 20, nextCursor: sorted.length > 20 ? items.at(-1)?.createdAtMs ?? null : null };
  }

  private async isCommentLikedBy(commentId: string, userId?: string): Promise<boolean> {
    if (!userId) return false;
    try {
      return (await getDoc(doc(db, 'feedsPostCommentLikes', `comment_${commentId}_${userId}`))).exists();
    } catch {
      // Only a badge: the comment still shows without it.
      return false;
    }
  }

  private async getAuthor(userId: string): Promise<CommentAuthor> {
    const user = userId ? await getDoc(doc(db, 'users', userId)) : null;
    const data: DocumentData = user?.data() ?? {};
    return {
      id: userId,
      firstName: typeof data.firstName === 'string' ? data.firstName : 'Deleted',
      lastName: typeof data.lastName === 'string' ? data.lastName : 'User',
      userName: typeof data.userName === 'string' ? data.userName : 'deleted-user',
      profileImage: typeof data.profilePicture === 'string' ? data.profilePicture : typeof data.profileImage === 'string' ? data.profileImage : null,
    };
  }

  private toMillis(value: unknown): number {
    if (value instanceof Date) return value.getTime();
    if (value && typeof value === 'object') {
      const timestamp = value as { seconds?: unknown; toMillis?: unknown };
      if (typeof timestamp.toMillis === 'function') return (timestamp.toMillis as () => number)();
      if (typeof timestamp.seconds === 'number') return timestamp.seconds * 1000;
    }
    return typeof value === 'number' ? value : 0;
  }

  private toPage<TItem>(response: PaginatedApiResponse<TItem>): CommentPage<TItem> {
    return {
      items: response.data ?? [],
      hasMore: response.pagination?.hasMore === true,
      nextCursor: response.pagination?.nextCursor ?? null,
    };
  }

  private validateContent(content: string, label: 'Comment' | 'Reply'): string {
    const normalized = content.trim();
    if (!normalized || normalized.length > 2000) throw new Error(`${label} must be between 1 and 2000 characters`);
    return normalized;
  }

  private readCommentMedia(value: unknown): CommentMediaAsset | null {
    if (!value || typeof value !== 'object') return null;
    const sticker = value as { id?: unknown; name?: unknown; imageUrl?: unknown; type?: unknown };
    if (typeof sticker.id !== 'string' || typeof sticker.name !== 'string' || typeof sticker.imageUrl !== 'string') return null;
    return {
      id: sticker.id,
      name: sticker.name,
      imageUrl: sticker.imageUrl,
      type: sticker.type === 'gif' ? 'gif' : 'sticker',
    };
  }
}

export const commentService = CommentService.getInstance();
