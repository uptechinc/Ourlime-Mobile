export type AnalyticsDomainId =
  | 'audience' | 'social' | 'communities' | 'events' | 'publishing' | 'marketplace' | 'ads' | 'jobs' | 'learning' | 'projects'
  | 'games' | 'wallet' | 'notifications' | 'administration' | 'authentication' | 'legal' | 'other';

export type AnalyticsGranularity = 'hour' | 'day' | 'week' | 'month';
export type AnalyticsRange = { start: Date; end: Date };

/** value is null when the records could not be counted. */
export type AdminAnalyticsMetric = { key: string; label: string; description: string; value: number | null };
export type AdminAnalyticsDomain = { id: AnalyticsDomainId; label: string; description: string; metrics: AdminAnalyticsMetric[] };

/** What happened inside a date range. null: that number could not be counted in full. */
export type AdminAnalyticsOverview = {
  members: number | null;
  content: number | null;
  engagement: number | null;
  pageViews: number | null;
  /** Queue sizes now, not limited to the range. */
  pendingReports: number | null;
  resolvedReports: number | null;
  pendingProducts: number | null;
  domains: AdminAnalyticsDomain[];
  isPartial: boolean;
};

export type AdminAnalyticsTrendPoint = { bucket: string; label: string; members: number; content: number; engagement: number; pageViews: number };
export type AdminAnalyticsRoute = { route: string; domain: string; views: number };

export type AdminAnalyticsTrend = {
  points: AdminAnalyticsTrendPoint[];
  topRoutes: AdminAnalyticsRoute[];
  /** True when there were more page views than one load reads, so the oldest are missing. */
  isSampled: boolean;
  isPartial: boolean;
};
