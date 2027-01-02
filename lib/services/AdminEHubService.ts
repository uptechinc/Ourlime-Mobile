import { AdminApiService } from './AdminApiService';
import { AdminModerationService, type AdminModerationReport } from './AdminModerationService';
import type { EHubSellerCategoryReviewItem, EHubSellerCategoryReviewPage, EHubSellerCategoryStatus, EHubSponsorshipChange, EHubSponsorshipRecord } from '@/lib/types/ehubDiscovery';
import type { EHubAdminCredential, EHubAdminCredentialDecision, EHubAdminListingReviewDecision, EHubAdminListingReviewItem, EHubAdminListingReviewPage, EHubAdminTransfer, EHubAdminTransferDecision } from '@/lib/types/ehubSeller';
import type { EHubListingReviewStatus } from '@/lib/utils/ehubRegulatedCategories';

type RouteBody<TData> = { status?: string; data?: TData; message?: string };

/** Report types for E-Hub listings (the website's /api/moderation/reports accepts these). */
export const EHUB_REPORT_CONTENT_TYPES = ['ehub_product', 'ehub_store', 'ehub_provider'] as const;
export type EHubReportContentType = (typeof EHUB_REPORT_CONTENT_TYPES)[number];

/**
 * E-Hub administration for the app: the regulated listing review queue (/api/admin/ehub/listing-reviews through the
 * adminApi function, which runs the website's route and checks the administrator) and the E-Hub slice of the
 * moderation reports. The admin layout gates every screen that uses it.
 */
export class AdminEHubService {
  private static instance: AdminEHubService;
  private readonly apiService = AdminApiService.getInstance();

  private constructor() {}

  public static getInstance(): AdminEHubService {
    if (!AdminEHubService.instance) AdminEHubService.instance = new AdminEHubService();
    return AdminEHubService.instance;
  }

  public async listListingReviews(status: EHubListingReviewStatus, cursor?: string | null): Promise<EHubAdminListingReviewPage> {
    const query = `status=${encodeURIComponent(status)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    return this.unwrap(await this.apiService.request<RouteBody<EHubAdminListingReviewPage>>(`/api/admin/ehub/listing-reviews?${query}`), 'The review queue could not be loaded.');
  }

  /** A rejection needs a reason of at least 5 characters; the seller sees it. */
  public async decideListingReview(decision: EHubAdminListingReviewDecision): Promise<EHubAdminListingReviewItem> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubAdminListingReviewItem>>('/api/admin/ehub/listing-reviews', { method: 'POST', body: decision }), 'The decision could not be saved.');
  }

  /** Business documents waiting for a check, and rejections the owner appealed. */
  public async listCredentials(): Promise<EHubAdminCredential[]> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubAdminCredential[]>>('/api/admin/ehub/credentials'), 'The documents could not be loaded.');
  }

  /** A short-lived link to the private document file. */
  public async getCredentialEvidenceUrl(credentialId: string): Promise<string> {
    const link = this.unwrap(await this.apiService.request<RouteBody<{ url: string; expiresAt: string }>>(`/api/admin/ehub/credentials?evidence=${encodeURIComponent(credentialId)}`), 'The document could not be opened.');
    return link.url;
  }

  public async decideCredential(decision: EHubAdminCredentialDecision): Promise<EHubAdminCredential> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubAdminCredential>>('/api/admin/ehub/credentials', { method: 'POST', body: decision }), 'The decision could not be saved.');
  }

  /** Storefront transfers both members agreed to, waiting for an administrator. */
  public async listTransfers(): Promise<EHubAdminTransfer[]> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubAdminTransfer[]>>('/api/admin/ehub/transfers'), 'The transfers could not be loaded.');
  }

  public async decideTransfer(decision: EHubAdminTransferDecision): Promise<EHubAdminTransfer> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubAdminTransfer>>('/api/admin/ehub/transfers', { method: 'POST', body: decision }), 'The decision could not be saved.');
  }

  public async listSellerCategories(status: EHubSellerCategoryStatus, cursor?: string | null): Promise<EHubSellerCategoryReviewPage> {
    const query = `status=${status}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    return this.unwrap(await this.apiService.request<RouteBody<EHubSellerCategoryReviewPage>>(`/api/admin/ehub-discovery/categories?${query}`), 'The categories could not be loaded.');
  }

  /** The public label may only change capitals and punctuation of the seller's words; the server checks. */
  public async reviewSellerCategory(input: { key: string; decision: EHubSellerCategoryStatus; label?: string; note?: string }): Promise<EHubSellerCategoryReviewItem> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubSellerCategoryReviewItem>>('/api/admin/ehub-discovery/categories', { method: 'PATCH', body: input }), 'The decision could not be saved.');
  }

  public async listSponsorships(): Promise<EHubSponsorshipRecord[]> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubSponsorshipRecord[]>>('/api/admin/ehub-discovery/sponsorships'), 'The sponsorships could not be loaded.');
  }

  public async getSponsorship(storeId: string): Promise<EHubSponsorshipRecord> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubSponsorshipRecord>>(`/api/admin/ehub-discovery/sponsorships?storeId=${encodeURIComponent(storeId)}`), 'Storefront not found.');
  }

  public async setSponsorship(change: EHubSponsorshipChange): Promise<EHubSponsorshipRecord> {
    return this.unwrap(await this.apiService.request<RouteBody<EHubSponsorshipRecord>>('/api/admin/ehub-discovery/sponsorships', { method: 'PUT', body: change }), 'The sponsorship could not be saved.');
  }

  /** The newest reports (the same 100 the Moderation screen loads) that are about E-Hub listings. */
  public async listEHubReports(): Promise<AdminModerationReport[]> {
    const reports = await AdminModerationService.getInstance().fetchReports();
    return reports.filter((report) => isEHubReport(report.contentType));
  }

  private unwrap<TData>(body: RouteBody<TData>, fallback: string): TData {
    if (body?.status !== 'success' || body.data === undefined) throw new Error(body?.message || fallback);
    return body.data;
  }
}

export function isEHubReport(contentType: string): contentType is EHubReportContentType {
  return (EHUB_REPORT_CONTENT_TYPES as readonly string[]).includes(contentType);
}

export const adminEHubService = AdminEHubService.getInstance();
