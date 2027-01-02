import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';

/**
 * App client for the advertising pilot (website: lib/ads/adPilotClient.ts). Sponsored posts are chosen and counted by
 * the Cloud Functions in functions/src/AdCampaignService.ts; nothing is paid for during the pilot.
 */

export type AdDisplayStatus = 'draft' | 'submitted' | 'changes_requested' | 'rejected' | 'approved' | 'paused' | 'removed' | 'completed' | 'scheduled';
export type AdCampaignSummary = {
  id: string;
  status: Exclude<AdDisplayStatus, 'completed' | 'scheduled'>;
  displayStatus: AdDisplayStatus;
  businessName: string;
  creative: { headline: string; body: string; imageUrl: string; imageAlt: string; callToAction: string };
  startsAt: string;
  endsAt: string;
  review: { decision: string; reason: string } | null;
  /** null means fewer than 10. */
  stats: { impressions: number | null; reach: number | null; clicks: number | null; hides: number | null };
};
export type ReviewAdCampaign = AdCampaignSummary & { advertiserUid: string; submittedAt: string; destination: string; category: string };
export type AdReviewAction = 'approve' | 'reject' | 'request_changes' | 'remove';
export type SponsoredPost = {
  campaignId: string; serveId: string; businessName: string; headline: string; body: string;
  imageUrl: string; imageAlt: string; callToAction: string; destination: string;
};

/** The website's AD_CATEGORY_LABELS (lib/ads/adPilotClient.ts). */
export const AD_CATEGORY_LABELS: { readonly [category: string]: string } = {
  food_and_drink: 'Food and drink',
  shopping: 'Shopping',
  home_and_services: 'Home and services',
  events_and_entertainment: 'Events and entertainment',
  arts_and_hobbies: 'Arts and hobbies',
  learning_and_skills: 'Learning and skills',
  other: 'Other local business',
};

export const AD_STATUS_LABELS: Record<AdDisplayStatus, string> = {
  draft: 'Draft',
  submitted: 'In review',
  changes_requested: 'Changes needed',
  rejected: 'Not approved',
  approved: 'Running',
  scheduled: 'Approved · starts later',
  paused: 'Paused',
  removed: 'Removed',
  completed: 'Finished',
};

export function formatAdCount(value: number | null): string {
  return value === null ? 'Fewer than 10' : value.toLocaleString();
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export const adPilotService = {
  async reviewQueue(scope: 'pending' | 'all'): Promise<ReviewAdCampaign[]> {
    const response = await httpsCallable<{ action: 'queue'; scope: 'pending' | 'all' }, { campaigns: ReviewAdCampaign[] }>(getFunctions(app), 'reviewAdCampaign')({ action: 'queue', scope });
    return response.data.campaigns ?? [];
  },
  async decide(action: AdReviewAction, campaignId: string, reason: string): Promise<void> {
    await httpsCallable(getFunctions(app), 'reviewAdCampaign')({ action, campaignId, reason });
  },
  async listCampaigns(): Promise<AdCampaignSummary[]> {
    try {
      const result = await httpsCallable<{ action: 'list' }, { campaigns: AdCampaignSummary[] }>(getFunctions(app), 'manageAdCampaign')({ action: 'list' });
      return result.data.campaigns ?? [];
    } catch (error) {
      console.warn('[AdPilotService.listCampaigns] Error:', message(error, 'unavailable'));
      throw new Error(message(error, 'Could not load your campaigns.'));
    }
  },
  async act(action: 'submit' | 'withdraw' | 'pause' | 'resume', campaignId: string): Promise<void> {
    await httpsCallable(getFunctions(app), 'manageAdCampaign')({ action, campaignId });
  },
  /** Never throws: on any failure the feed shows no Sponsored post. */
  async sponsored(count: number): Promise<SponsoredPost[]> {
    try {
      const result = await httpsCallable<{ placement: string; count: number }, { posts: SponsoredPost[] }>(getFunctions(app), 'getSponsoredPosts')({ placement: 'home_feed', count });
      return result.data.posts ?? [];
    } catch (error) {
      console.warn('[AdPilotService.sponsored] Error:', message(error, 'unavailable'));
      return [];
    }
  },
  async recordEvent(type: 'impression' | 'click', post: SponsoredPost): Promise<void> {
    try {
      await httpsCallable(getFunctions(app), 'recordAdEvents')({ events: [{ type, campaignId: post.campaignId, serveId: post.serveId }] });
    } catch (error) {
      console.warn('[AdPilotService.recordEvent] Error:', message(error, 'unavailable'));
    }
  },
  async hide(campaignId: string): Promise<void> {
    await httpsCallable(getFunctions(app), 'hideAd')({ campaignId });
  },
};

/** One Sponsored post after every this many posts (after posts 8, 16 and 24). */
export const SPONSORED_EVERY = 8;
export const SPONSORED_MAX_SLOTS = 3;

export function sponsoredSlotAfter<T>(index: number, posts: T[]): T | null {
  if ((index + 1) % SPONSORED_EVERY !== 0) return null;
  return posts[(index + 1) / SPONSORED_EVERY - 1] ?? null;
}
