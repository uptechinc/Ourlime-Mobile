import type { AdminAnalyticsRoute, AdminAnalyticsTrendPoint, AnalyticsDomainId, AnalyticsGranularity, AnalyticsRange } from '@/lib/types/adminAnalytics';

/** What the website's lib/services/AdminAnalyticsService.ts measures. Keep the two lists the same. */
export type AnalyticsMetricDefinition = {
  key: string;
  label: string;
  description: string;
  collectionName: string;
  timestampField: string;
  domain: AnalyticsDomainId;
  /** mixed: some documents hold a Timestamp and others ISO text. */
  dateStorage?: 'timestamp' | 'iso' | 'mixed';
};

export type AnalyticsSignal = 'members' | 'content' | 'engagement' | 'pageViews';
export type AnalyticsEvent = { occurredAt: Date; signal: AnalyticsSignal };
export type AnalyticsRouteEvent = { occurredAt: Date; route: string; domain: string };

export const COMMUNITY_COMMENTS_KEY = 'community-comments';

export const ANALYTICS_DOMAINS: readonly { id: AnalyticsDomainId; label: string; description: string }[] = [
  { id: 'audience', label: 'Audience & relationships', description: 'Member acquisition, follows, and accepted connections.' },
  { id: 'social', label: 'Social feed', description: 'Feed posts, limes, moments, polls, and conversations.' },
  { id: 'communities', label: 'Communities', description: 'Community creation, membership, publishing, and response.' },
  { id: 'events', label: 'Events', description: 'Event publishing, registrations, and discussion.' },
  { id: 'publishing', label: 'Blogs & publishing', description: 'Long-form blogs and articles published on Ourlime.' },
  { id: 'marketplace', label: 'Marketplace & eHub', description: 'Product submissions and seller ownership records.' },
  { id: 'ads', label: 'Ads marketplace', description: 'Offers, bookings, reviews, and payment activity.' },
  { id: 'jobs', label: 'Jobs', description: 'Professional and quick-task opportunities.' },
  { id: 'learning', label: 'eLearning', description: 'Courses, enrollments, and assignment submissions.' },
  { id: 'projects', label: 'Project management', description: 'Collaborative projects created during the period.' },
  { id: 'games', label: 'Games', description: 'Visits to Wordle, GeoGuesser, and the games directory.' },
  { id: 'wallet', label: 'Wallet', description: 'Visits to the wallet experience.' },
  { id: 'notifications', label: 'Notifications', description: 'Visits to the notification center.' },
  { id: 'administration', label: 'Trust & administration', description: 'Reports, moderation actions, and administrative activity.' },
  { id: 'authentication', label: 'Authentication', description: 'Registration, login, verification, and recovery journeys.' },
  { id: 'legal', label: 'Legal & policy', description: 'Privacy and terms page engagement.' },
];

export const ANALYTICS_METRICS: readonly AnalyticsMetricDefinition[] = [
  { key: 'members', label: 'New members', description: 'User profiles created', collectionName: 'users', timestampField: 'createdAt', domain: 'audience' },
  { key: 'friendships', label: 'Connections', description: 'Friendship records created', collectionName: 'friendship', timestampField: 'createdAt', domain: 'audience' },
  { key: 'followers', label: 'Follows', description: 'Follower relationships created', collectionName: 'followers', timestampField: 'createdAt', domain: 'audience' },
  { key: 'feed-posts', label: 'Feed posts', description: 'Posts published to the primary feed', collectionName: 'feedPosts', timestampField: 'createdAt', domain: 'social' },
  { key: 'limes', label: 'Limes', description: 'Short-form reels published', collectionName: 'reels', timestampField: 'createdAt', domain: 'social' },
  { key: 'moments', label: 'Moments', description: 'Temporary moments published', collectionName: 'moments', timestampField: 'createdAt', domain: 'social' },
  { key: 'polls', label: 'Polls', description: 'Polls created', collectionName: 'polls', timestampField: 'timestamp', domain: 'social' },
  { key: 'communities', label: 'Communities', description: 'Communities created', collectionName: 'communityVariant', timestampField: 'createdAt', domain: 'communities' },
  { key: 'memberships', label: 'Memberships', description: 'Community memberships started', collectionName: 'communityVariantMembership', timestampField: 'from', domain: 'communities' },
  { key: 'community-posts', label: 'Community posts', description: 'Posts published inside communities', collectionName: 'communityVariantDetails', timestampField: 'createdAt', domain: 'communities' },
  { key: COMMUNITY_COMMENTS_KEY, label: 'Comments', description: 'Community post comments', collectionName: 'feedsPostComments', timestampField: 'createdAt', domain: 'communities' },
  { key: 'community-likes', label: 'Likes', description: 'Community post likes', collectionName: 'communityVariantDetailsLikes', timestampField: 'timestamp', domain: 'communities' },
  { key: 'events', label: 'Events', description: 'Events published', collectionName: 'events', timestampField: 'createdAt', domain: 'events', dateStorage: 'iso' },
  { key: 'event-registrations', label: 'Registrations', description: 'Event attendance registrations', collectionName: 'eventAttendees', timestampField: 'createdAt', domain: 'events', dateStorage: 'mixed' },
  { key: 'event-comments', label: 'Comments', description: 'Event discussion comments', collectionName: 'eventVariantComments', timestampField: 'timestamp', domain: 'events' },
  { key: 'blogs', label: 'Blogs & articles', description: 'Long-form publications created', collectionName: 'blogsAndArticles', timestampField: 'createdAt', domain: 'publishing' },
  { key: 'products', label: 'Products', description: 'Marketplace product submissions', collectionName: 'products', timestampField: 'createdAt', domain: 'marketplace' },
  { key: 'ownership-records', label: 'Seller records', description: 'Product ownership records created', collectionName: 'ownership', timestampField: 'createdAt', domain: 'marketplace' },
  { key: 'ad-offers', label: 'Offers', description: 'Advertising offers created', collectionName: 'adsOffers', timestampField: 'createdAt', domain: 'ads' },
  { key: 'ad-bookings', label: 'Bookings', description: 'Advertising bookings created', collectionName: 'adsBookings', timestampField: 'createdAt', domain: 'ads' },
  { key: 'ad-reviews', label: 'Reviews', description: 'Advertising marketplace reviews', collectionName: 'adsReviews', timestampField: 'createdAt', domain: 'ads' },
  { key: 'ad-transactions', label: 'Transactions', description: 'Advertising payment transactions', collectionName: 'adsPaymentTransactions', timestampField: 'createdAt', domain: 'ads' },
  { key: 'jobs', label: 'Jobs', description: 'Job opportunities published', collectionName: 'jobs', timestampField: 'basic_info.createdAt', domain: 'jobs' },
  { key: 'courses', label: 'Courses', description: 'Courses created', collectionName: 'courses', timestampField: 'createdAt', domain: 'learning' },
  { key: 'enrollments', label: 'Enrollments', description: 'Students enrolled in courses', collectionName: 'enrollments', timestampField: 'enrolledAt', domain: 'learning' },
  { key: 'submissions', label: 'Submissions', description: 'Assignment submissions created', collectionName: 'assignmentSubmissions', timestampField: 'createdAt', domain: 'learning' },
  { key: 'projects', label: 'Projects', description: 'Collaborative projects created', collectionName: 'projects', timestampField: 'createdAt', domain: 'projects' },
  { key: 'reports', label: 'Reports', description: 'Content reports submitted', collectionName: 'reports', timestampField: 'createdAt', domain: 'administration' },
  { key: 'moderation-actions', label: 'Moderation actions', description: 'Moderation history records created', collectionName: 'moderationHistory', timestampField: 'createdAt', domain: 'administration' },
  { key: 'admin-actions', label: 'Admin actions', description: 'Administrative audit actions', collectionName: 'adminLogs', timestampField: 'createdAt', domain: 'administration' },
];

/** The website's groups: what counts as published content and as engagement. */
export const ANALYTICS_CONTENT_KEYS: readonly string[] = ['feed-posts', 'community-posts', 'limes', 'moments', 'polls', 'blogs'];
export const ANALYTICS_ENGAGEMENT_KEYS: readonly string[] = ['friendships', 'followers', COMMUNITY_COMMENTS_KEY, 'community-likes', 'event-comments', 'event-registrations'];

export function getGranularity(
  range: AnalyticsRange
): AnalyticsGranularity {
  const durationHours =
    (range.end.getTime() - range.start.getTime()) / (60 * 60 * 1000);
  if (durationHours <= 48) {
    return 'hour';
  }
  if (durationHours <= 24 * 45) {
    return 'day';
  }
  if (durationHours <= 24 * 365 * 3) {
    return 'week';
  }
  return 'month';
}

export function getBucketStart(
  date: Date,
  granularity: AnalyticsGranularity
): Date {
  const bucket = new Date(date);
  bucket.setMinutes(0, 0, 0);

  if (granularity === 'hour') {
    return bucket;
  }

  bucket.setHours(0, 0, 0, 0);
  if (granularity === 'week') {
    const day = bucket.getDay();
    bucket.setDate(bucket.getDate() - day);
  } else if (granularity === 'month') {
    bucket.setDate(1);
  }
  return bucket;
}

export function formatBucketLabel(
  date: Date,
  granularity: AnalyticsGranularity
): string {
  if (granularity === 'hour') {
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
    });
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: granularity === 'month' ? undefined : 'numeric',
    year: granularity === 'month' ? '2-digit' : undefined,
  });
}

export function getNextBucketStart(
  date: Date,
  granularity: AnalyticsGranularity
): Date {
  const nextBucket = new Date(date);
  if (granularity === 'hour') {
    nextBucket.setHours(nextBucket.getHours() + 1);
  } else if (granularity === 'day') {
    nextBucket.setDate(nextBucket.getDate() + 1);
  } else if (granularity === 'week') {
    nextBucket.setDate(nextBucket.getDate() + 7);
  } else {
    nextBucket.setMonth(nextBucket.getMonth() + 1);
  }
  return nextBucket;
}

export function getTrendBucketStarts(range: AnalyticsRange): Date[] {
  const granularity = getGranularity(range);
  const starts: Date[] = [];
  const cursor = getBucketStart(range.start, granularity);

  while (cursor.getTime() <= range.end.getTime() && starts.length < 120) {
    starts.push(new Date(cursor));
    const nextBucket = getNextBucketStart(cursor, granularity);
    cursor.setTime(nextBucket.getTime());
  }

  return starts;
}

export function buildTrend(
  events: AnalyticsEvent[],
  range: AnalyticsRange,
  registrations: Map<string, number>
): AdminAnalyticsTrendPoint[] {
  const granularity = getGranularity(range);
  const points: AdminAnalyticsTrendPoint[] = getTrendBucketStarts(range).map(
    (bucketStart) => ({
      bucket: bucketStart.toISOString(),
      label: formatBucketLabel(bucketStart, granularity),
      members: registrations.get(bucketStart.toISOString()) ?? 0,
      content: 0,
      engagement: 0,
      pageViews: 0,
    })
  );
  const bucketByKey = new Map<string, AdminAnalyticsTrendPoint>();
  points.forEach((point) => bucketByKey.set(point.bucket, point));

  events.forEach((event) => {
    const key = getBucketStart(event.occurredAt, granularity).toISOString();
    const point = bucketByKey.get(key);
    if (point) {
      point[event.signal] += 1;
    }
  });

  return points;
}

export function buildTopRoutes(routeEvents: AnalyticsRouteEvent[]): AdminAnalyticsRoute[] {
  const routeMap = new Map<string, AdminAnalyticsRoute>();
  routeEvents.forEach((event) => {
    const existingRoute = routeMap.get(event.route);
    if (existingRoute) {
      existingRoute.views += 1;
      return;
    }

    routeMap.set(event.route, {
      route: event.route,
      domain: event.domain,
      views: 1,
    });
  });

  return Array.from(routeMap.values())
    .sort((firstRoute, secondRoute) => secondRoute.views - firstRoute.views)
    .slice(0, 10);
}
