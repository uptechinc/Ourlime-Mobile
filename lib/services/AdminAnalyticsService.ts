import { collection, getCountFromServer, getDocs, limit, orderBy, query, Timestamp, where, type QueryConstraint } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import {
  ANALYTICS_CONTENT_KEYS, ANALYTICS_DOMAINS, ANALYTICS_ENGAGEMENT_KEYS, ANALYTICS_METRICS, COMMUNITY_COMMENTS_KEY, buildTopRoutes, buildTrend,
  getGranularity, getNextBucketStart, getTrendBucketStarts, type AnalyticsEvent, type AnalyticsMetricDefinition, type AnalyticsRouteEvent, type AnalyticsSignal,
} from '@/lib/helpers/adminAnalytics';
import type { AdminAnalyticsOverview, AdminAnalyticsTrend, AnalyticsRange } from '@/lib/types/adminAnalytics';
import { adminApiService } from './AdminApiService';

/** The most records one source gives to the trend. Newest first, so a busy range loses its oldest ones. */
const MAX_EVENTS_PER_SOURCE = 5000;

/** Numbers for a date range, from the same records as the website's analytics page. Administrators only (Firestore rules). */
export class AdminAnalyticsService {
  private static instance: AdminAnalyticsService;

  private constructor() {}

  public static getInstance(): AdminAnalyticsService {
    if (!AdminAnalyticsService.instance) AdminAnalyticsService.instance = new AdminAnalyticsService();
    return AdminAnalyticsService.instance;
  }

  /** Counts only, so it costs little. The trend is loaded on its own. */
  public async fetchOverview(range: AnalyticsRange): Promise<AdminAnalyticsOverview> {
    const [counts, pageViews, pendingReports, resolvedReports, pendingProducts] = await Promise.all([
      Promise.all(ANALYTICS_METRICS.map(async (definition) => [definition.key, await this.countMetric(definition, range)] as const)),
      this.count('analyticsEvents', this.dateConstraints('createdAt', 'timestamp', range)),
      this.count('reports', [where('status', '==', 'pending')]),
      this.count('reports', [where('status', '==', 'resolved')]),
      this.count('products', [where('status', '==', 'pending')]),
    ]);
    const values = new Map(counts);
    const sum = (keys: readonly string[]): number | null => keys.reduce<number | null>((total, key) => {
      const value = values.get(key) ?? null;
      return total === null || value === null ? null : total + value;
    }, 0);
    const overview = { members: values.get('members') ?? null, content: sum(ANALYTICS_CONTENT_KEYS), engagement: sum(ANALYTICS_ENGAGEMENT_KEYS), pageViews, pendingReports, resolvedReports, pendingProducts };
    return {
      ...overview,
      domains: ANALYTICS_DOMAINS
        .map((domain) => ({
          ...domain,
          metrics: ANALYTICS_METRICS.filter((metric) => metric.domain === domain.id)
            .map((metric) => ({ key: metric.key, label: metric.label, description: metric.description, value: values.get(metric.key) ?? null })),
        }))
        .filter((domain) => domain.metrics.length > 0),
      isPartial: Object.values(overview).includes(null) || counts.some(([, value]) => value === null),
    };
  }

  /** Activity over time and the most visited pages. Reads the records themselves, so it runs only when asked for. */
  public async fetchTrend(range: AnalyticsRange): Promise<AdminAnalyticsTrend> {
    const [registrations, feedPosts, communityPosts, comments, routes] = await Promise.all([
      this.loadRegistrations(range),
      this.loadSignal('feed-posts', 'content', range),
      this.loadSignal('community-posts', 'content', range),
      this.loadCommunityComments(range),
      this.loadRouteEvents(range),
    ]);
    const events: AnalyticsEvent[] = [
      ...(feedPosts ?? []),
      ...(communityPosts ?? []),
      ...(comments ?? []).map((occurredAt): AnalyticsEvent => ({ occurredAt, signal: 'engagement' })),
      ...(routes ?? []).map(({ occurredAt }): AnalyticsEvent => ({ occurredAt, signal: 'pageViews' })),
    ];
    return {
      points: buildTrend(events, range, registrations.counts),
      topRoutes: buildTopRoutes(routes ?? []),
      isSampled: routes?.length === MAX_EVENTS_PER_SOURCE,
      isPartial: registrations.failed || !feedPosts || !communityPosts || !comments || !routes,
    };
  }

  private async countMetric(definition: AnalyticsMetricDefinition, range: AnalyticsRange): Promise<number | null> {
    if (definition.key === COMMUNITY_COMMENTS_KEY) return (await this.loadCommunityComments(range))?.length ?? null;
    if (definition.dateStorage !== 'mixed') return this.count(definition.collectionName, this.dateConstraints(definition.timestampField, definition.dateStorage, range));
    const [asTimestamp, asText] = await Promise.all((['timestamp', 'iso'] as const).map((storage) => this.count(definition.collectionName, this.dateConstraints(definition.timestampField, storage, range))));
    return asTimestamp === null || asText === null ? null : asTimestamp + asText;
  }

  private dateConstraints(field: string, storage: AnalyticsMetricDefinition['dateStorage'], range: AnalyticsRange): QueryConstraint[] {
    const toStored = (date: Date): string | Timestamp => (storage === 'iso' ? date.toISOString() : Timestamp.fromDate(date));
    return [where(field, '>=', toStored(range.start)), where(field, '<=', toStored(range.end))];
  }

  /** null when the records could not be counted. */
  private async count(collectionName: string, constraints: QueryConstraint[]): Promise<number | null> {
    try {
      return (await getCountFromServer(query(collection(db, collectionName), ...constraints))).data().count;
    } catch (error: unknown) {
      console.error('[AdminAnalyticsService.count] Error:', collectionName, error instanceof Error ? error.message : error);
      return null;
    }
  }

  /** When community posts were commented on. The server reads them: the rules do not let an app list all comments. */
  private async loadCommunityComments(range: AnalyticsRange): Promise<Date[] | null> {
    try {
      const period = `start=${encodeURIComponent(range.start.toISOString())}&end=${encodeURIComponent(range.end.toISOString())}`;
      const { dates } = await adminApiService.request<{ dates: string[] }>(`/api/admin/metrics/community-comments?${period}`, { timeoutMs: 30_000 });
      return dates.map((date) => new Date(date));
    } catch (error: unknown) {
      console.error('[AdminAnalyticsService.loadCommunityComments] Error:', error instanceof Error ? error.message : error);
      return null;
    }
  }

  private async loadSignal(key: string, signal: AnalyticsSignal, range: AnalyticsRange): Promise<AnalyticsEvent[] | null> {
    const definition = ANALYTICS_METRICS.find((metric) => metric.key === key);
    if (!definition) return null;
    try {
      const snapshot = await getDocs(query(
        collection(db, definition.collectionName),
        ...this.dateConstraints(definition.timestampField, definition.dateStorage, range),
        orderBy(definition.timestampField, 'desc'),
        limit(MAX_EVENTS_PER_SOURCE),
      ));
      return snapshot.docs.flatMap((document): AnalyticsEvent[] => {
        const occurredAt: unknown = document.get(definition.timestampField);
        return occurredAt instanceof Timestamp ? [{ occurredAt: occurredAt.toDate(), signal }] : [];
      });
    } catch (error: unknown) {
      console.error('[AdminAnalyticsService.loadSignal] Error:', key, error instanceof Error ? error.message : error);
      return null;
    }
  }

  private async loadRouteEvents(range: AnalyticsRange): Promise<AnalyticsRouteEvent[] | null> {
    try {
      const snapshot = await getDocs(query(collection(db, 'analyticsEvents'), ...this.dateConstraints('createdAt', 'timestamp', range), orderBy('createdAt', 'desc'), limit(MAX_EVENTS_PER_SOURCE)));
      return snapshot.docs.flatMap((document): AnalyticsRouteEvent[] => {
        const occurredAt: unknown = document.get('createdAt');
        const route: unknown = document.get('route');
        const domain: unknown = document.get('domain');
        return occurredAt instanceof Timestamp && typeof route === 'string' && typeof domain === 'string' ? [{ occurredAt: occurredAt.toDate(), route, domain }] : [];
      });
    } catch (error: unknown) {
      console.error('[AdminAnalyticsService.loadRouteEvents] Error:', error instanceof Error ? error.message : error);
      return null;
    }
  }

  /** New members in every step of the trend, counted without reading the members. */
  private async loadRegistrations(range: AnalyticsRange): Promise<{ counts: Map<string, number>; failed: boolean }> {
    const granularity = getGranularity(range);
    const results = await Promise.all(getTrendBucketStarts(range).map(async (bucketStart) => {
      const bucketEnd = getNextBucketStart(bucketStart, granularity);
      const isLast = bucketEnd > range.end;
      const value = await this.count('users', [
        where('createdAt', '>=', Timestamp.fromDate(bucketStart < range.start ? range.start : bucketStart)),
        where('createdAt', isLast ? '<=' : '<', Timestamp.fromDate(isLast ? range.end : bucketEnd)),
      ]);
      return { bucket: bucketStart.toISOString(), value };
    }));
    return { counts: new Map(results.map(({ bucket, value }) => [bucket, value ?? 0])), failed: results.some(({ value }) => value === null) };
  }
}

export const adminAnalyticsService = AdminAnalyticsService.getInstance();
