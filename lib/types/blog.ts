import type { BlogCommentMode, BlogCorrectionNote, BlogLicence } from '@/lib/services/BlogPublishingService';
export type BlogSource = {
  title: string;
  url: string;
  author: string;
  publishDate?: string | Date;
  type: string;
  citation: string;
  status?: 'unchecked' | 'reachable' | 'unavailable';
  lastCheckedAt?: { seconds?: number };
};

export type BlogCategory = {
  name: string;
  description?: string;
  postCount?: number;
  slug?: string;
  isActive?: boolean;
};

export type BlogTag = {
  name: string;
  slug?: string;
  postCount?: number;
};

export type BlogEngagement = {
  likesCount: number;
  sharesCount: number;
  commentsCount: number;
  viewsCount: number;
  readTimeAverage: number;
};

export type BlogPostType = 'blog' | 'article';
export type BlogPublicationStatus = 'draft' | 'scheduled' | 'published' | 'archived' | 'removed';
export type BlogContentLabel = 'opinion' | 'sponsored' | 'ai_assisted' | 'personal_experience';

export type BlogAuthorSummary = {
  id?: string;
  name: string;
  avatar: string;
  bio?: string;
  role?: string;
  company?: string;
  followersCount?: number;
  isVerified?: boolean;
};

export type ContentBlock = {
  type: 'paragraph' | 'heading' | 'image' | 'list' | 'quote' | 'callout' | 'conclusion' | string;
  content?: string;
  level?: number;
  src?: string;
  alt?: string;
  caption?: string;
  position?: 'left' | 'right' | 'center';
  items?: {
    title?: string;
    content?: string;
  }[];
  style?: {
    height?: string;
    width?: string;
    margin?: string;
    padding?: string;
    listType?: 'ordered' | 'unordered' | string;
    calloutType?: 'info' | 'warning' | 'success' | string;
    [key: string]: string | undefined;
  };
  author?: string;
  title?: string;
};

export type BlogCommentReply = {
  isDeleted?: boolean;
  id: string;
  userId: string;
  text: string;
  createdAt: { seconds?: number; toDate?: () => Date } | string | Date;
  authorName: string;
  authorAvatar: string;
  isVerified?: boolean;
  likesCount?: number;
  isLiked?: boolean;
};

export type BlogCommentLikeState = { isLiked: boolean; likesCount: number };

export type BlogComment = {
  id: string;
  userId: string;
  text: string;
  createdAt: { seconds?: number; toDate?: () => Date } | string | Date;
  authorName: string;
  authorAvatar: string;
  isVerified?: boolean;
  likesCount?: number;
  isLiked?: boolean;
  replies?: BlogCommentReply[];
  isDeleted?: boolean;
  status?: string;
};

export type BlogPostDetail = {
  id: string;
  userId: string;
  title: string;
  type: BlogPostType;
  excerpt: string;
  content: string | ContentBlock[];
  coverImage: string;
  categoryId: string;
  category?: string;
  slug?: string;
  readTime?: number;
  sources?: BlogSource[];
  tags: BlogTag[];
  categories: BlogCategory[];
  engagement: BlogEngagement[];
  author: BlogAuthorSummary;
  createdAt?: { seconds?: number; toDate?: () => Date } | string | Date;
  updatedAt?: { seconds?: number; toDate?: () => Date } | string | Date;
  status: BlogPublicationStatus;
  contentLabels?: BlogContentLabel[];
  /** blogsAndArticles/{id}.flags.trending (set by moderation; the web list shows these under "Trending Now"). */
  isTrending?: boolean;
  coverImageAlt?: string;
  coverImageCaption?: string;
  commentMode?: BlogCommentMode;
  licence?: BlogLicence;
  /** Visible "Correction" notes the author added after publishing. */
  corrections?: BlogCorrectionNote[];
  scheduledAtMs?: number | null;
  /** When the post first went live (older posts: unset, createdAt is used). */
  publishedAtMs?: number | null;
};

/** A blog linked in a feed post, shown as a card under the post text. */
export type BlogLinkCard = { id: string; title: string; excerpt: string; coverImage: string; coverImageAlt: string; readTime: number; authorName: string };

/** A comment held for the author's approval (comment setting "approval"). */
export type BlogPendingComment = { id: string; userId: string; text: string; parentId: string | null; authorName: string; createdAtMs: number | null };

export type BlogSortOption = 'newest' | 'most_liked' | 'most_commented' | 'trending';
export type BlogTypeFilter = 'all' | BlogPostType;

/** A post under "Related reading", read from the post document alone. */
export type BlogRelatedPost = { id: string; title: string; coverImage: string; coverImageAlt: string; categoryId: string; readTime: number; createdAtMs: number };

/** Card model for the blog list, normalized from GET /api/blogs&articles items. */
export type BlogListItem = {
  id: string;
  userId: string;
  title: string;
  excerpt: string;
  coverImage: string;
  type: BlogPostType;
  categoryId: string;
  categoryName: string;
  tags: string[];
  readTime: number;
  createdAtMs: number | null;
  status: BlogPublicationStatus;
  author: { id: string; name: string; avatar: string; isVerified: boolean };
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  isTrending?: boolean;
};

/** Mirrors the web list query params (app/blogs/page.tsx → GET /api/blogs&articles). */
export type BlogListQuery = {
  search: string;
  category: string;
  tags: string[];
  type: BlogTypeFilter;
  sort: BlogSortOption;
};

export type BlogPage = { items: BlogListItem[]; page: number; total: number; popularTags: string[] };

export type BlogPostUpdate = Partial<Pick<BlogPostDetail, 'title' | 'excerpt' | 'coverImage' | 'categoryId'>> & {
  content?: string;
  tags?: string[];
  status?: 'draft' | 'published' | 'archived';
  disclaimerAcceptance?: { accepted: boolean };
};

/** Mirrors Ourlime-Web CreateBlogModal form state; submitted to POST /api/blogs&articles. */
export type BlogEditorSource = {
  title: string;
  url: string;
  author: string;
  publishDate: string;
  type: string;
  citation: string;
};

export type BlogEditorDraft = {
  title: string;
  type: BlogPostType;
  excerpt: string;
  content: string;
  coverImage: string;
  categoryId: string;
  tags: string[];
  sources: BlogEditorSource[];
  /** Describes the cover for screen readers; required before the post goes live. */
  coverImageAlt: string;
  coverImageCaption: string;
  commentMode: BlogCommentMode;
  licence: BlogLicence;
  /** 'schedule' publishes at scheduledAtMs (5 minutes to a year ahead) instead of now. */
  publishMode: 'now' | 'schedule';
  scheduledAtMs: number | null;
  /** Shown to readers as a correction; only for a post that is already published. */
  correctionNote: string;
};

export type BlogSubmitStatus = 'published' | 'draft' | 'scheduled';

/** One of the author's posts on "My posts" (web /blogs/my-posts), with its counters. */
export type BlogMyPost = {
  id: string; title: string; slug: string; status: BlogPublicationStatus; coverImage: string;
  createdAtMs: number | null; updatedAtMs: number | null; scheduledAtMs: number | null;
  viewsCount: number; likesCount: number; commentsCount: number;
};

/** An older app account draft (users/{uid}/contentDrafts) that has not moved to the shared drafts yet. */
export type BlogAppDraft = { id: string; title: string; lastSavedAt: string };

/** A category authors can file under (managed by admins in blogCategories). */
export type BlogCategoryOption = { id: string; label: string };

export type BlogSubmitResult = { postId: string; slug: string; readTime: number };
