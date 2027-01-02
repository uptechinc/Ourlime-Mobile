import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit as limitTo,
  orderBy,
  query,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { contentDateService } from '@/lib/services/ContentDateService';
import { auth, db, storage } from '@/lib/firebaseConfig';
import { appServerService } from '@/lib/services/AppServerService';
import { blogContentService } from '@/lib/services/BlogContentService';
import { contentDraftService } from '@/lib/services/ContentDraftService';
import { nativeEngagementService } from '@/lib/services/NativeEngagementService';
import { nativeSessionService } from '@/lib/services/NativeSessionService';
import { pageAccessService } from '@/lib/services/PageAccessService';
import { savedService } from '@/lib/services/SavedService';
import { matchesBlogCategory, rankRelatedBlogs } from '@/lib/services/BlogRelatedRules';
import { blogPublishingService } from '@/lib/services/BlogPublishingService';
import type {
  BlogAuthorSummary,
  BlogAppDraft,
  BlogCategoryOption,
  BlogLinkCard,
  BlogMyPost,
  BlogPendingComment,
  BlogCategory,
  BlogComment,
  BlogCommentLikeState,
  BlogCommentReply,
  BlogEditorDraft,
  BlogEngagement,
  BlogListItem,
  BlogListQuery,
  BlogPage,
  BlogPostDetail,
  BlogPostUpdate,
  BlogPublicationStatus,
  BlogRelatedPost,
  BlogSource,
  BlogSubmitResult,
  BlogSubmitStatus,
  BlogTag,
  ContentBlock,
} from '@/lib/types/blog';

export type { BlogListItem } from '@/lib/types/blog';

export const BLOG_PAGE_SIZE = 6;
// Kept identical to Ourlime-Web lib/blogs&articles/blogSecurity.ts.
export const AUTHOR_DISCLAIMER_VERSION = '2026-08-25';
const MAX_TAG_COUNT = 10;
const LIST_CACHE_MS = 60_000;

/** Thrown when a post does not exist or is not visible to the viewer (web: 404 BLOG_NOT_FOUND). */
export class BlogNotFoundError extends Error {
  public constructor() {
    super('Article not found.');
    this.name = 'BlogNotFoundError';
  }
}

type LoadedPost = { detail: BlogPostDetail; tagNames: string[]; searchText: string };
/** A listing candidate read from the post document alone (no subcollections), used to filter, sort and page. */
type CandidatePost = { id: string; data: DocumentData; createdAt: number; categoryId: string; type: 'blog' | 'article'; tagNames: string[]; tagLabels: string[]; searchText: string };
/** The most posts one listing reads (newest first); filters, search and sorting work within this window. */
const BLOG_SCAN_LIMIT = 300;
type AuthorRecord = BlogAuthorSummary & { identityVerified: boolean };

const text = (value: unknown, fallback = ''): string => (typeof value === 'string' ? value : fallback);
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

// Ported from Ourlime-Web blogSecurity.ts (the app has no server to do this for it).
const sanitizeBlogHtml = (content: string): string => blogContentService.sanitizeHtml(content);
const sanitizePlainText = (value: string, maximumLength: number): string => blogContentService.plainText(value, maximumLength);
const isSafeExternalUrl = (value: string): boolean => blogContentService.isSafeExternalUrl(value);

/**
 * Blogs & Articles for the app. Reads come from Firestore with the same data model as the website's
 * /api/blogs&articles routes; writes go through the Cloud Functions callables (publishContentDraft,
 * updateBlogPost, archiveBlog, mutateEngagement), since the rules let no client write blog records.
 */
export class BlogsAndArticlesService {
  private static instance: BlogsAndArticlesService;
  private readonly postCache = new Map<string, BlogListItem | BlogPostDetail>();
  private readonly authorCache = new Map<string, Promise<AuthorRecord>>();
  private listCache: { loadedAt: number; ownerId: string | null; posts: Promise<CandidatePost[]> } | null = null;
  private categoryCache: { loadedAt: number; categories: Promise<BlogCategoryOption[]> } | null = null;
  private metricsCache = new Map<string, { loadedAt: number; metrics: Promise<BlogEngagement> }>();
  private cacheOwnerId: string | null = null;

  private constructor() {}

  public static getInstance(): BlogsAndArticlesService {
    if (!BlogsAndArticlesService.instance) BlogsAndArticlesService.instance = new BlogsAndArticlesService();
    return BlogsAndArticlesService.instance;
  }

  // ── Post cache (instant detail render from a tapped card) ──

  private reconcileCacheOwner(): void {
    const ownerId = auth.currentUser?.uid ?? null;
    if (ownerId !== this.cacheOwnerId) { this.postCache.clear(); this.cacheOwnerId = ownerId; }
  }

  public cachePost(post: BlogListItem | BlogPostDetail): void {
    this.reconcileCacheOwner();
    if (!post?.id) return;
    if (this.postCache.size >= 100) this.postCache.delete(this.postCache.keys().next().value ?? '');
    this.postCache.set(post.id, post);
  }

  public getCachedPost(postId: string): BlogListItem | BlogPostDetail | null {
    this.reconcileCacheOwner();
    return this.postCache.get(postId) ?? null;
  }

  private invalidateList(): void {
    this.listCache = null;
  }

  // ── Listing (web: GET /api/blogs&articles) ──

  public async listPosts(listQuery: BlogListQuery, page: number): Promise<BlogPage> {
    const viewerId = auth.currentUser?.uid ?? null;
    let posts = await this.loadPublishedPosts();

    if (listQuery.category === 'Saved') {
      if (!viewerId) throw new Error('Please sign in to view your saved blogs.');
      const savedIds = new Set(await savedService.getSavedIds('blog', 1000));
      posts = posts.filter((post) => savedIds.has(post.id));
    } else if (listQuery.category && listQuery.category !== 'All') {
      const managed = await this.loadManagedCategories();
      posts = posts.filter((post) => matchesBlogCategory(post.categoryId, listQuery.category, managed));
    }
    if (listQuery.tags.length > 0) {
      const required = listQuery.tags.map((tag) => tag.toLowerCase());
      posts = posts.filter((post) => required.every((tag) => post.tagNames.includes(tag)));
    }
    if (listQuery.type !== 'all') posts = posts.filter((post) => post.type === listQuery.type);
    const search = listQuery.search.trim().toLowerCase();
    if (search) posts = posts.filter((post) => post.searchText.includes(search));

    let sorted = [...posts].sort((first, second) => second.createdAt - first.createdAt);
    if (listQuery.sort !== 'newest') {
      // Engagement totals are read only to sort by them, and only for this bounded window.
      const metrics = new Map(await Promise.all(sorted.map(async (post) => [post.id, await this.loadMetrics(post.id)] as const)));
      const read = (post: CandidatePost) => metrics.get(post.id) ?? { likesCount: 0, commentsCount: 0, viewsCount: 0, sharesCount: 0, readTimeAverage: 0 };
      const score = (post: CandidatePost) => {
        if (listQuery.sort === 'most_liked') return read(post).likesCount;
        if (listQuery.sort === 'most_commented') return read(post).commentsCount;
        return read(post).viewsCount + read(post).likesCount * 3 + read(post).commentsCount * 5;
      };
      sorted = sorted.sort((first, second) => score(second) - score(first) || second.createdAt - first.createdAt);
    }

    const tagCounts = new Map<string, number>();
    sorted.forEach((post) => post.tagLabels.forEach((tag) => tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)));
    const popularTags = [...tagCounts.entries()].sort((first, second) => second[1] - first[1]).slice(0, 10).map(([name]) => name);

    // Only the page shown is loaded in full (categories, tags, engagement, author).
    const pagePosts = await Promise.all(sorted.slice((page - 1) * BLOG_PAGE_SIZE, page * BLOG_PAGE_SIZE).map((post) => this.loadPost(post.id, post.data, false)));
    const items = pagePosts.map((post) => this.toListItem(post.detail));
    items.forEach((item) => this.cachePost(item));
    return { items, page, total: sorted.length, popularTags };
  }

  /** The newest published posts (at most BLOG_SCAN_LIMIT), read once per minute without their subcollections. */
  private loadPublishedPosts(): Promise<CandidatePost[]> {
    const ownerId = auth.currentUser?.uid ?? null;
    if (this.listCache && this.listCache.ownerId === ownerId && Date.now() - this.listCache.loadedAt < LIST_CACHE_MS) return this.listCache.posts;
    const posts = (async () => {
      const published = query(collection(db, 'blogsAndArticles'), where('status', '==', 'published'), orderBy('createdAt', 'desc'), limitTo(BLOG_SCAN_LIMIT));
      // Without the (status, createdAt) index the equality filter alone still works.
      const snapshot = await getDocs(published).catch(() => getDocs(query(collection(db, 'blogsAndArticles'), where('status', '==', 'published'), limitTo(BLOG_SCAN_LIMIT))));
      return snapshot.docs.filter((document) => this.isVisible(document.data())).map((document) => this.toCandidate(document.id, document.data()));
    })();
    this.listCache = { loadedAt: Date.now(), ownerId, posts };
    posts.catch(() => { if (this.listCache?.posts === posts) this.listCache = null; });
    return posts;
  }

  private toCandidate(id: string, data: DocumentData): CandidatePost {
    const tagLabels = Array.isArray(data.tags) ? data.tags.filter((tag): tag is string => typeof tag === 'string' && tag.length > 0) : [];
    const content = typeof data.content === 'string' ? data.content.replace(/<[^>]*>/g, ' ') : '';
    const categoryId = text(data.categoryId);
    return {
      id, data, categoryId,
      createdAt: contentDateService.toMilliseconds(data.createdAt) ?? 0,
      type: data.type === 'article' ? 'article' : 'blog',
      tagLabels,
      tagNames: tagLabels.map((tag) => tag.toLowerCase()),
      searchText: [text(data.title), text(data.excerpt), content, categoryId, ...tagLabels].join(' ').toLowerCase(),
    };
  }

  private loadMetrics(postId: string): Promise<BlogEngagement> {
    const cached = this.metricsCache.get(postId);
    if (cached && Date.now() - cached.loadedAt < LIST_CACHE_MS) return cached.metrics;
    const metrics = getDoc(doc(db, 'blogsAndArticles', postId, 'engagement', 'metrics')).then((snapshot) => {
      const data = snapshot.data() ?? {};
      return { likesCount: count(data.likesCount), sharesCount: count(data.sharesCount), commentsCount: count(data.commentsCount), viewsCount: count(data.viewsCount), readTimeAverage: count(data.readTimeAverage) };
    }).catch(() => ({ likesCount: 0, sharesCount: 0, commentsCount: 0, viewsCount: 0, readTimeAverage: 0 }));
    this.metricsCache.set(postId, { loadedAt: Date.now(), metrics });
    if (this.metricsCache.size > 400) this.metricsCache.delete(this.metricsCache.keys().next().value ?? '');
    return metrics;
  }

  private isVisible(data: DocumentData): boolean {
    return data.isDeleted !== true && data.status !== 'deleted' && data.status !== 'removed' && !data.accountLifecycleHiddenAt;
  }

  private async loadPost(postId: string, data: DocumentData, includeSources: boolean): Promise<LoadedPost> {
    const [categorySnap, tagSnap, engagementSnap, sourceSnap, author] = await Promise.all([
      getDocs(collection(db, 'blogsAndArticles', postId, 'categories')),
      getDocs(collection(db, 'blogsAndArticles', postId, 'tags')),
      getDocs(collection(db, 'blogsAndArticles', postId, 'engagement')),
      includeSources ? getDocs(collection(db, 'blogsAndArticles', postId, 'sources')) : Promise.resolve(null),
      this.resolveAuthor(text(data.userId)),
    ]);
    const categories: BlogCategory[] = categorySnap.docs.map((entry) => ({ name: text(entry.data().name), slug: text(entry.data().slug) })).filter((entry) => entry.name);
    const tags: BlogTag[] = tagSnap.docs.map((entry) => ({ name: text(entry.data().name), slug: text(entry.data().slug) })).filter((entry) => entry.name);
    const metricsData = engagementSnap.docs[0]?.data() ?? {};
    const engagement: BlogEngagement = {
      likesCount: count(metricsData.likesCount),
      sharesCount: count(metricsData.sharesCount),
      commentsCount: count(metricsData.commentsCount),
      viewsCount: count(metricsData.viewsCount),
      readTimeAverage: count(metricsData.readTimeAverage),
    };
    const sources: BlogSource[] = (sourceSnap?.docs ?? []).map((entry) => {
      const source = entry.data();
      const publishMs = contentDateService.toMilliseconds(source.publishDate);
      return {
        title: text(source.title), url: text(source.url), author: text(source.author),
        publishDate: publishMs ? new Date(publishMs).toISOString() : undefined,
        type: text(source.type), citation: text(source.citation),
      };
    });
    const categoryId = text(data.categoryId);
    const content: string | ContentBlock[] = Array.isArray(data.content) ? (data.content as ContentBlock[]) : sanitizeBlogHtml(text(data.content));
    const createdMs = contentDateService.toMilliseconds(data.createdAt);
    const updatedMs = contentDateService.toMilliseconds(data.updatedAt);
    const { identityVerified, ...authorSummary } = author;
    const detail: BlogPostDetail = {
      id: postId,
      userId: text(data.userId),
      title: text(data.title),
      type: data.type === 'article' ? 'article' : 'blog',
      excerpt: text(data.excerpt),
      content,
      coverImage: text(data.coverImage),
      categoryId,
      category: categories[0]?.name || categoryId,
      slug: text(data.slug),
      readTime: count(data.readTime),
      sources,
      tags,
      categories,
      engagement: [engagement],
      author: { ...authorSummary, isVerified: identityVerified },
      createdAt: createdMs ? new Date(createdMs).toISOString() : undefined,
      updatedAt: updatedMs ? new Date(updatedMs).toISOString() : undefined,
      status: this.readStatus(data.status),
      isTrending: Boolean(data.flags && typeof data.flags === 'object' && (data.flags as { trending?: unknown }).trending === true),
      coverImageAlt: text(data.coverImageAlt),
      coverImageCaption: text(data.coverImageCaption),
      commentMode: blogPublishingService.readCommentMode(data.commentMode),
      licence: blogPublishingService.readLicence(data.licence),
      corrections: blogPublishingService.readCorrections(data.corrections),
      scheduledAtMs: contentDateService.toMilliseconds(data.scheduledAt),
      publishedAtMs: contentDateService.toMilliseconds(data.publishedAt),
    };
    const plainContent = typeof content === 'string' ? content.replace(/<[^>]*>/g, ' ') : '';
    const searchText = [detail.title, detail.excerpt, plainContent, author.name, categoryId, ...tags.map((tag) => tag.name)].join(' ').toLowerCase();
    return { detail, tagNames: tags.flatMap((tag) => [tag.name.toLowerCase(), (tag.slug ?? '').toLowerCase()]), searchText };
  }

  /** Same author/avatar resolution as the web blog routes. */
  private resolveAuthor(userId: string): Promise<AuthorRecord> {
    const fallback: AuthorRecord = { id: userId, name: 'Unknown Author', avatar: '', identityVerified: false };
    if (!userId) return Promise.resolve(fallback);
    const cached = this.authorCache.get(userId);
    if (cached) return cached;
    const pending = (async (): Promise<AuthorRecord> => {
      const userSnap = await getDoc(doc(db, 'users', userId)).catch(() => null);
      const user = userSnap?.exists() ? userSnap.data() : null;
      if (!user) return fallback;
      const profileImage: unknown = user.profileImage;
      let avatar = typeof profileImage === 'string' ? profileImage
        : profileImage && typeof profileImage === 'object' && typeof (profileImage as { imageURL?: unknown }).imageURL === 'string' ? (profileImage as { imageURL: string }).imageURL
        : text(user.avatar) || text(user.photoURL) || text(user.profilePicture);
      try {
        const setAs = await getDocs(query(collection(db, 'profileImageSetAs'), where('userId', '==', userId), where('setAs', '==', 'profile'), limitTo(1)));
        const imageId = text(setAs.docs[0]?.data().profileImageId);
        if (imageId) {
          const imageSnap = await getDoc(doc(db, 'profileImages', imageId));
          const imageUrl = text(imageSnap.data()?.imageURL);
          if (imageUrl) avatar = imageUrl;
        }
      } catch { /* Non-fatal, like the web. */ }
      return {
        id: userId,
        name: text(user.userName) || `${text(user.firstName)} ${text(user.lastName)}`.trim() || 'Unknown Author',
        avatar,
        bio: text(user.bio),
        role: text(user.role),
        company: text(user.company),
        followersCount: count(user.followersCount),
        isVerified: user.identityVerificationStatus === 'verified',
        identityVerified: user.identityVerificationStatus === 'verified' || user.verificationStatus === 'verified',
      };
    })();
    this.authorCache.set(userId, pending);
    if (this.authorCache.size > 200) this.authorCache.delete(this.authorCache.keys().next().value ?? '');
    return pending;
  }

  // ── Detail (web: GET /api/blogs&articles/{id}) ──

  /** A post by its id (app links, notifications) or by its slug (website links /blogs/{slug}). */
  public async getPostDetail(postKey: string): Promise<BlogPostDetail> {
    let postId = postKey;
    let data: DocumentData | null = null;
    const snapshot = await getDoc(doc(db, 'blogsAndArticles', postKey)).catch(() => null);
    if (snapshot?.exists()) data = snapshot.data();
    else if (blogPublishingService.isSlugShaped(postKey)) {
      const bySlug = await getDocs(query(collection(db, 'blogsAndArticles'), where('status', '==', 'published'), where('slug', '==', postKey), limitTo(1))).catch(() => null);
      const match = bySlug?.docs[0];
      if (match) { postId = match.id; data = match.data(); }
    }
    const isOwner = Boolean(data && auth.currentUser?.uid && data.userId === auth.currentUser.uid);
    if (!data || !this.isVisible(data) || (data.status !== 'published' && !isOwner)) throw new BlogNotFoundError();
    const { detail } = await this.loadPost(postId, data, true);
    this.cachePost(detail);
    return detail;
  }

  /** A small card for a blog linked in a feed post (web: GET /api/blogs&articles/{id}/preview). Null when not public. */
  public async getPreview(postKey: string): Promise<BlogLinkCard | null> {
    try {
      let postId = postKey;
      let data: DocumentData | null = null;
      const snapshot = await getDoc(doc(db, 'blogsAndArticles', postKey)).catch(() => null);
      if (snapshot?.exists()) data = snapshot.data();
      else if (blogPublishingService.isSlugShaped(postKey)) {
        const bySlug = await getDocs(query(collection(db, 'blogsAndArticles'), where('status', '==', 'published'), where('slug', '==', postKey), limitTo(1)));
        const match = bySlug.docs[0];
        if (match) { postId = match.id; data = match.data(); }
      }
      if (!data || data.status !== 'published' || !this.isVisible(data)) return null;
      const author = await this.resolveAuthor(text(data.userId));
      return {
        id: postId,
        title: text(data.title),
        excerpt: text(data.excerpt),
        coverImage: text(data.coverImage),
        coverImageAlt: text(data.coverImageAlt),
        readTime: count(data.readTime),
        authorName: author.name,
      };
    } catch (previewError: unknown) {
      console.error('[BlogsAndArticlesService.getPreview] Error:', previewError instanceof Error ? previewError.message : previewError);
      return null;
    }
  }

  // ── Owner actions (web: PATCH / DELETE /api/blogs&articles/{id}) ──

  private async requireOwnedPost(postId: string): Promise<{ userId: string; data: DocumentData }> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('You must be signed in.');
    const snapshot = await getDoc(doc(db, 'blogsAndArticles', postId));
    const data = snapshot.exists() ? snapshot.data() : null;
    if (!data || data.isDeleted === true || data.status === 'removed') throw new BlogNotFoundError();
    if (data.userId !== userId) throw new Error('Only the author can change this post.');
    return { userId, data };
  }

  /** Throws the web's publishing errors when the author may not publish. */
  private async assertCanPublish(userId: string): Promise<void> {
    const userSnap = await getDoc(doc(db, 'users', userId));
    const user = userSnap.data() ?? {};
    if (user.identityVerificationStatus !== 'verified' && user.verificationStatus !== 'verified') {
      throw new Error('Identity verification is required to create or publish blogs.');
    }
    if (user.blogPublishingSuspended === true) throw new Error('Your blog publishing privileges are suspended.');
  }

  /** The author's edit goes through the updateBlogPost callable (the rules keep blog documents server-written). */
  public async updatePost(postId: string, update: BlogPostUpdate): Promise<{ id: string; status: BlogPublicationStatus }> {
    const { userId, data } = await this.requireOwnedPost(postId);
    const targetStatus: BlogSubmitStatus = update.status === 'published' || update.status === 'draft'
      ? update.status
      : data.status === 'published' ? 'published' : 'draft';
    if (targetStatus === 'published') {
      await this.assertCanPublish(userId);
      if (update.disclaimerAcceptance?.accepted !== true) throw new Error('Accept the current disclaimer before publishing changes.');
    }
    const result = await this.callServer<{ id: string; status: BlogSubmitStatus }>(userId, 'updateBlogPost', {
      postId,
      status: targetStatus,
      disclaimerAccepted: update.disclaimerAcceptance?.accepted === true,
      ...(update.title !== undefined ? { title: update.title } : {}),
      ...(update.excerpt !== undefined ? { excerpt: update.excerpt } : {}),
      ...(update.content !== undefined ? { content: update.content } : {}),
      ...(update.coverImage !== undefined ? { coverImage: update.coverImage } : {}),
      ...(update.categoryId !== undefined ? { categoryId: update.categoryId } : {}),
      ...(update.tags !== undefined ? { tags: update.tags.slice(0, MAX_TAG_COUNT) } : {}),
    });
    this.postCache.delete(postId);
    this.invalidateList();
    return { id: result.id, status: result.status };
  }

  public async deletePost(postId: string): Promise<void> {
    const { userId } = await this.requireOwnedPost(postId);
    await this.callServer<void>(userId, 'archiveBlog', { postId });
    this.postCache.delete(postId);
    this.invalidateList();
  }

  /** Blog writes run on the server; the session bridge must be ready first (same as the engagement calls). */
  private async callServer<TResponse>(userId: string, name: string, data: object): Promise<TResponse> {
    pageAccessService.assertMutation('/blogs');
    await nativeSessionService.ensure(userId);
    return appServerService.call<TResponse>(name, data);
  }

  // ── Interactions (web: /api/blogs&articles/{id}/interactions) ──

  public async getInteractions(postId: string): Promise<{ isLiked: boolean; isSaved: boolean }> {
    const userId = auth.currentUser?.uid;
    if (!userId) return { isLiked: false, isSaved: false };
    const [like, saved] = await Promise.all([
      getDoc(doc(db, 'blogsAndArticles', postId, 'likes', userId)),
      savedService.isSaved('blog', postId),
    ]);
    return { isLiked: like.exists(), isSaved: saved };
  }

  /** Likes, saves and views go through mutateEngagement, which keeps one record per member and the totals. */
  public async updateInteraction(postId: string, action: 'like' | 'save' | 'view', enabled?: boolean): Promise<void> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    await nativeEngagementService.mutate(userId, {
      kind: 'blog',
      targetId: postId,
      action: action === 'save' ? 'bookmark' : action,
      active: action === 'view' ? true : enabled === true,
    });
    if (action === 'like') this.invalidateList();
  }

  // ── Comments (web: /api/blogs&articles/{id}/comments) ──

  public async getComments(postId: string): Promise<BlogComment[]> {
    const viewerId = auth.currentUser?.uid ?? null;
    const [snapshot, likes] = await Promise.all([
      getDocs(query(collection(db, 'blogsAndArticles', postId, 'comments'), orderBy('createdAt', 'desc'), limitTo(50))),
      // commentLikes is server-written and not readable under the rules; a denied read shows no likes as the viewer's.
      viewerId ? getDocs(query(collection(db, 'blogsAndArticles', postId, 'commentLikes'), where('userId', '==', viewerId))).catch(() => null) : Promise.resolve(null),
    ]);
    const liked = new Set((likes?.docs ?? []).map((entry) => `${text(entry.data().commentId)}:${text(entry.data().replyId)}`));
    const visible = snapshot.docs.filter((entry) => entry.data().isDeleted !== true && entry.data().status !== 'deleted');
    return Promise.all(visible.map(async (entry): Promise<BlogComment> => {
      const data = entry.data();
      const author = await this.resolveAuthor(text(data.userId));
      // Replies are stored in the comment (website and older app versions) or, from the server, under comments/{id}/replies.
      const nativeReplies = count(data.replyCount) > 0
        ? (await getDocs(query(collection(db, 'blogsAndArticles', postId, 'comments', entry.id, 'replies'), limitTo(50))).catch(() => null))?.docs
          .filter((reply) => !/^legacy_\d+$/.test(reply.id) && reply.data().isDeleted !== true)
          .map((reply): DocumentData => ({ ...reply.data(), id: reply.id })) ?? []
        : [];
      const storedReplies: DocumentData[] = [...(Array.isArray(data.replies) ? data.replies : []), ...nativeReplies];
      const replies: BlogCommentReply[] = await Promise.all(storedReplies.map(async (reply: DocumentData): Promise<BlogCommentReply> => {
        const replyAuthor = await this.resolveAuthor(text(reply.userId));
        return {
          id: text(reply.id),
          userId: text(reply.userId),
          text: text(reply.text) || text(reply.content),
          createdAt: this.toIso(reply.createdAt),
          authorName: text(reply.authorName) || replyAuthor.name,
          authorAvatar: replyAuthor.avatar || text(reply.authorAvatar),
          isVerified: reply.isVerified === true,
          isDeleted: reply.isDeleted === true,
          likesCount: count(reply.likesCount),
          isLiked: liked.has(`${entry.id}:${text(reply.id)}`),
        };
      }));
      return {
        id: entry.id,
        userId: text(data.userId),
        text: text(data.text) || text(data.content),
        createdAt: this.toIso(data.createdAt),
        authorName: author.name,
        authorAvatar: author.avatar,
        isVerified: author.isVerified === true,
        likesCount: count(data.likesCount),
        isLiked: liked.has(`${entry.id}:`),
        replies,
      };
    }));
  }

  /**
   * A comment, or a reply to commentId, through mutateEngagement (it also moves the comment total). pending is true
   * when the author approves comments first; closed posts are refused by the server.
   */
  public async addComment(postId: string, commentText: string, commentId?: string): Promise<{ pending: boolean }> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    const body = sanitizePlainText(commentText, 2000);
    if (!body) throw new Error('Comment cannot be empty.');
    const result = await nativeEngagementService.mutate(userId, { kind: 'blog', targetId: postId, action: 'comment', text: body, ...(commentId ? { parentId: commentId } : {}) });
    return { pending: result.pending === true };
  }

  /** The author's queue of comments awaiting approval (reviewBlogComments callable). */
  public async getPendingComments(postId: string): Promise<BlogPendingComment[]> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    const result = await this.callServer<{ pending?: BlogPendingComment[] }>(userId, 'reviewBlogComments', { postId, action: 'list' });
    return result.pending ?? [];
  }

  public async decidePendingComment(postId: string, pendingId: string, decision: 'approve' | 'reject'): Promise<void> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    await this.callServer<{ ok?: true }>(userId, 'reviewBlogComments', { postId, pendingId, action: decision });
  }

  /** The comment's author removes it (the server keeps the comment total in step). */
  public async deleteComment(postId: string, commentId: string): Promise<void> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    await nativeEngagementService.mutate(userId, { kind: 'blog', targetId: postId, action: 'delete_comment', commentId });
  }

  /** Likes a comment, or a reply (replyId) under commentId, through mutateEngagement. */
  public async setCommentLike(postId: string, commentId: string, enabled: boolean, replyId?: string): Promise<BlogCommentLikeState> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    const result = await nativeEngagementService.mutate(userId, {
      kind: 'blog', targetId: postId, action: 'comment_like', active: enabled,
      ...(replyId ? { parentId: commentId, commentId: replyId } : { commentId }),
    });
    return { isLiked: result.active ?? enabled, likesCount: result.count ?? 0 };
  }

  // ── Editor ──

  public createDraft(): BlogEditorDraft {
    return {
      title: '', type: 'blog', excerpt: '', content: '', coverImage: '', categoryId: '', tags: [], sources: [],
      coverImageAlt: '', coverImageCaption: '', commentMode: 'open', licence: 'all_rights_reserved', publishMode: 'now', scheduledAtMs: null, correctionNote: '',
    };
  }

  /** Converts a loaded post into editor state (web: CreateBlogModal initialData). */
  public toEditorDraft(post: BlogPostDetail): BlogEditorDraft {
    return {
      title: post.title,
      type: post.type,
      excerpt: post.excerpt,
      content: typeof post.content === 'string' ? post.content : '',
      coverImage: post.coverImage,
      coverImageAlt: post.coverImageAlt ?? '',
      coverImageCaption: post.coverImageCaption ?? '',
      commentMode: post.commentMode ?? 'open',
      licence: post.licence ?? 'all_rights_reserved',
      publishMode: post.status === 'scheduled' ? 'schedule' : 'now',
      scheduledAtMs: post.scheduledAtMs ?? null,
      correctionNote: '',
      categoryId: post.categoryId,
      tags: post.tags.map((tag) => tag.name).filter(Boolean),
      sources: (post.sources ?? []).map((source) => ({
        title: source.title,
        url: source.url,
        author: source.author,
        publishDate: typeof source.publishDate === 'string' ? source.publishDate.split('T')[0] : '',
        type: source.type,
        citation: source.citation,
      })),
    };
  }

  // Same key shape as the web editor's localStorage autosave: blog-draft-{userId}[-{editBlogId}].
  private draftKey(userId: string, editBlogId?: string): string {
    return `blog-draft-${userId}${editBlogId ? `-${editBlogId}` : ''}`;
  }

  public async saveDraft(userId: string, draft: BlogEditorDraft, editBlogId?: string): Promise<void> {
    if (!userId || auth.currentUser?.uid !== userId) return;
    await AsyncStorage.setItem(this.draftKey(userId, editBlogId), JSON.stringify(draft));
  }

  public async loadDraft(userId: string, editBlogId?: string): Promise<BlogEditorDraft | null> {
    const saved = await AsyncStorage.getItem(this.draftKey(userId, editBlogId));
    if (!saved) return null;
    try {
      const parsed = JSON.parse(saved) as Partial<BlogEditorDraft>;
      if (typeof parsed.title !== 'string' || typeof parsed.content !== 'string') return null;
      return {
        ...this.createDraft(),
        ...parsed,
        tags: Array.isArray(parsed.tags) ? parsed.tags.filter((tag): tag is string => typeof tag === 'string') : [],
        sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      };
    } catch {
      return null;
    }
  }

  public async clearDraft(userId: string, editBlogId?: string): Promise<void> {
    await AsyncStorage.removeItem(this.draftKey(userId, editBlogId));
  }

  /** Uploads to the author's own Storage folder, like the web editor (blogs/{uid}/covers/). */
  public async uploadCoverImage(localUri: string): Promise<string> {
    const uploaderId = auth.currentUser?.uid;
    if (!uploaderId) throw new Error('Please sign in to upload a cover image.');
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const image = await manipulateAsync(localUri, [{ resize: { width: 1600 } }], { compress: 0.85, format: SaveFormat.JPEG });
    const blob = await (await fetch(image.uri)).blob();
    if (blob.size >= 5 * 1024 * 1024) throw new Error('Image size must be less than 5MB.');
    const storageReference = ref(storage, `blogs/${uploaderId}/covers/${Date.now()}.jpg`);
    await uploadBytes(storageReference, blob, { contentType: 'image/jpeg' });
    return getDownloadURL(storageReference);
  }

  /**
   * The editor's submit, through the saveBlogPost callable: the same checks, fields and error codes as the website's
   * POST and PATCH /api/blogs&articles routes. Drafts, scheduled and published posts all live in blogsAndArticles,
   * so a draft saved here can be resumed on the website and the other way round.
   */
  public async submitPost(draft: BlogEditorDraft, status: BlogSubmitStatus, disclaimerAccepted: boolean, editBlogId?: string): Promise<BlogSubmitResult> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in to publish.');
    const goesLive = status === 'published' || status === 'scheduled';
    if (goesLive && !disclaimerAccepted) throw new Error('Accept the current Author Publishing Disclaimer before publishing.');
    const title = sanitizePlainText(draft.title, 180);
    const excerpt = sanitizePlainText(draft.excerpt, 500);
    const content = sanitizeBlogHtml(draft.content);
    const categoryId = sanitizePlainText(draft.categoryId, 80);
    if (!title || !excerpt || !blogContentService.hasText(content) || !categoryId) throw new Error('Title, excerpt, content, and category are required.');
    const tags = [...new Set(draft.tags.map((tag) => sanitizePlainText(tag, 40)).filter(Boolean))];
    if (tags.length > MAX_TAG_COUNT) throw new Error(`A maximum of ${MAX_TAG_COUNT} tags is allowed.`);
    const sources = draft.sources.filter((source) => source.url.trim());
    if (sources.some((source) => !isSafeExternalUrl(source.url) || !Number.isFinite(Date.parse(source.publishDate)))) throw new Error('Every source must use a valid HTTP or HTTPS URL and date.');
    if (draft.coverImage && !/^https:\/\//i.test(draft.coverImage)) throw new Error('The cover image link is not valid.');
    if (goesLive) {
      const altProblem = blogPublishingService.getAltTextProblem(draft.coverImage, draft.coverImageAlt, content);
      if (altProblem) throw new Error(altProblem);
    }
    if (status === 'scheduled' && !draft.scheduledAtMs) throw new Error('Choose when to publish.');
    const result = await this.callServer<{ id: string; status: BlogSubmitStatus; slug: string }>(userId, 'saveBlogPost', {
      ...(editBlogId ? { postId: editBlogId } : { type: draft.type, sources: sources.map((source) => ({
        title: sanitizePlainText(source.title, 200), url: source.url.trim(), author: sanitizePlainText(source.author, 120),
        publishDate: source.publishDate, type: sanitizePlainText(source.type, 50), citation: sanitizePlainText(source.citation, 500),
      })) }),
      status, title, excerpt, content, categoryId, tags,
      coverImage: draft.coverImage, coverImageAlt: draft.coverImageAlt, coverImageCaption: draft.coverImageCaption,
      commentMode: draft.commentMode, licence: draft.licence,
      ...(status === 'scheduled' ? { scheduledAt: draft.scheduledAtMs } : {}),
      ...(draft.correctionNote.trim() ? { correctionNote: draft.correctionNote.trim() } : {}),
      disclaimerAccepted,
    });
    await this.clearDraft(userId, editBlogId);
    if (editBlogId) this.postCache.delete(editBlogId);
    this.invalidateList();
    return { postId: result.id, slug: result.slug, readTime: blogContentService.readTime(content) };
  }

  // ── My posts (web /blogs/my-posts) ──

  /** The author's own posts with their counters (one metrics read per post, at most 100 posts). */
  public async listMyPosts(): Promise<BlogMyPost[]> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    const snapshot = await getDocs(query(collection(db, 'blogsAndArticles'), where('userId', '==', userId), limitTo(100)));
    const posts = await Promise.all(snapshot.docs.map(async (entry): Promise<BlogMyPost | null> => {
      const data = entry.data();
      if (!this.isVisible(data)) return null;
      const metrics = (await getDoc(doc(db, 'blogsAndArticles', entry.id, 'engagement', 'metrics')).catch(() => null))?.data() ?? {};
      return {
        id: entry.id, title: text(data.title) || 'Untitled draft', slug: text(data.slug), status: this.readStatus(data.status), coverImage: text(data.coverImage),
        createdAtMs: contentDateService.toMilliseconds(data.createdAt), updatedAtMs: contentDateService.toMilliseconds(data.updatedAt),
        scheduledAtMs: contentDateService.toMilliseconds(data.scheduledAt),
        viewsCount: count(metrics.viewsCount), likesCount: count(metrics.likesCount), commentsCount: count(metrics.commentsCount),
      };
    }));
    return posts.filter((post): post is BlogMyPost => post !== null)
      .sort((first, second) => (second.updatedAtMs ?? second.createdAtMs ?? 0) - (first.updatedAtMs ?? first.createdAtMs ?? 0));
  }

  /** Older app account drafts that are not in the shared drafts yet (see adoptAppDraft). */
  public async listAppDrafts(): Promise<BlogAppDraft[]> {
    const userId = auth.currentUser?.uid;
    if (!userId) return [];
    await contentDraftService.sync(userId).catch(() => undefined);
    const drafts = await contentDraftService.list(userId);
    return drafts.flatMap((draft): BlogAppDraft[] => (draft.kind === 'blog' ? [{ id: draft.id, title: draft.payload.title || draft.name || 'Untitled draft', lastSavedAt: draft.lastSavedAt }] : []));
  }

  /** Moves an app account draft into the shared drafts (blogsAndArticles), so either platform can resume it. */
  public async adoptAppDraft(draftId: string): Promise<string> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    await contentDraftService.sync(userId);
    const result = await this.callServer<{ id: string }>(userId, 'adoptAppBlogDraft', { draftId });
    // The account draft now carries a receipt; syncing takes it off this device's draft list.
    await contentDraftService.sync(userId).catch(() => undefined);
    this.invalidateList();
    return result.id;
  }

  /** Turns a scheduled post back into a draft (web: Cancel schedule). */
  public async cancelSchedule(postId: string): Promise<void> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Please sign in.');
    await this.callServer<{ id: string }>(userId, 'saveBlogPost', { postId, status: 'draft' });
    this.postCache.delete(postId);
    this.invalidateList();
  }

  /** Categories admins manage (blogCategories); the built-in list until any exist. */
  public async getCategories(fallback: BlogCategoryOption[]): Promise<BlogCategoryOption[]> {
    try {
      const snapshot = await getDocs(collection(db, 'blogCategories'));
      const categories = snapshot.docs
        .map((entry) => ({ id: entry.id, label: text(entry.data().name), isActive: entry.data().isActive !== false, order: count(entry.data().order) }))
        .filter((entry) => entry.isActive && entry.label)
        .sort((first, second) => first.order - second.order || first.label.localeCompare(second.label));
      return categories.length > 0 ? categories.map(({ id, label }) => ({ id, label })) : fallback;
    } catch (categoryError: unknown) {
      console.error('[BlogsAndArticlesService.getCategories] Error:', categoryError instanceof Error ? categoryError.message : categoryError);
      return fallback;
    }
  }

  /** The managed categories for the list filter, read at most once per minute. */
  private loadManagedCategories(): Promise<BlogCategoryOption[]> {
    if (!this.categoryCache || Date.now() - this.categoryCache.loadedAt >= LIST_CACHE_MS) this.categoryCache = { loadedAt: Date.now(), categories: this.getCategories([]) };
    return this.categoryCache.categories;
  }

  /** Up to three other published posts in the same category, then sharing a tag (web: GET /api/blogs&articles/{id}/related). */
  public async getRelatedPosts(postId: string, categoryId: string, tags: string[]): Promise<BlogRelatedPost[]> {
    const posts = collection(db, 'blogsAndArticles');
    const sharedTags = tags.filter((tag) => tag.length > 0).slice(0, 10);
    const read = async (constraint: ReturnType<typeof where>): Promise<BlogRelatedPost[]> => {
      try {
        // The published filter is what the security rules ask of a reader's query.
        const snapshot = await getDocs(query(posts, where('status', '==', 'published'), constraint, limitTo(30)));
        return snapshot.docs.filter((entry) => this.isVisible(entry.data())).map((entry) => {
          const data = entry.data();
          return {
            id: entry.id, title: text(data.title), coverImage: text(data.coverImage), coverImageAlt: text(data.coverImageAlt), categoryId: text(data.categoryId),
            readTime: count(data.readTime), createdAtMs: contentDateService.toMilliseconds(data.createdAt) ?? 0,
          };
        });
      } catch (relatedError: unknown) {
        console.error('[BlogsAndArticlesService.getRelatedPosts] Error:', relatedError instanceof Error ? relatedError.message : relatedError);
        return [];
      }
    };
    const [sameCategory, sharedTag] = await Promise.all([
      categoryId ? read(where('categoryId', '==', categoryId)) : Promise.resolve([]),
      sharedTags.length > 0 ? read(where('tags', 'array-contains-any', sharedTags)) : Promise.resolve([]),
    ]);
    return rankRelatedBlogs(postId, sameCategory, sharedTag);
  }

  // ── Mapping ──

  private readStatus(value: unknown): BlogPublicationStatus {
    return value === 'draft' || value === 'scheduled' || value === 'archived' || value === 'removed' ? value : 'published';
  }

  private toIso(value: unknown): string {
    const milliseconds = contentDateService.toMilliseconds(value);
    return new Date(milliseconds ?? Date.now()).toISOString();
  }

  private toListItem(post: BlogPostDetail): BlogListItem {
    const metrics = post.engagement[0];
    return {
      id: post.id,
      userId: post.userId,
      title: post.title,
      excerpt: post.excerpt,
      coverImage: post.coverImage,
      type: post.type,
      categoryId: post.categoryId,
      categoryName: post.categories[0]?.name || post.categoryId || 'General',
      tags: post.tags.map((tag) => tag.name),
      readTime: post.readTime ?? 0,
      createdAtMs: contentDateService.toMilliseconds(post.createdAt),
      status: post.status,
      author: { id: post.userId, name: post.author.name, avatar: post.author.avatar, isVerified: post.author.isVerified === true },
      likesCount: metrics?.likesCount ?? 0,
      commentsCount: metrics?.commentsCount ?? 0,
      viewsCount: metrics?.viewsCount ?? 0,
      isTrending: post.isTrending === true,
    };
  }
}

export const blogsAndArticlesService = BlogsAndArticlesService.getInstance();
