import { getFunctions } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import { httpsCallable } from 'firebase/functions';
import { EHubError, eHubService } from '@/lib/services/EHubService';
import type {
  EHubAdminAppointmentResolutionPage, EHubAppointmentEventInput, EHubAppointmentResolutionOutcome, EHubAppointmentResolutionStatus, EHubAvailabilityInput, EHubCoarseAvailability,
  EHubDiscoverableQuoteInput, EHubOpenQuoteRequestPage, EHubOpenRequestProviders, EHubOwnOpenQuoteRequestPage, EHubProviderAvailability,
  EHubQuoteComparison, EHubQuoteDetail, EHubQuoteFileDownload, EHubQuoteInput, EHubQuotePage, EHubQuoteProvider, EHubSellerQuoteInsights,
} from '@/lib/types/ehubQuotes';

/** Actions that change one quote and answer with its id. */
export type EHubQuoteMutationAction = Exclude<EHubQuoteInput['action'], 'provider' | 'list' | 'detail' | 'download_attachment' | 'compare' | 'create_project'
  | 'seller_quote_insights' | 'get_availability' | 'save_availability' | 'create_discoverable' | 'list_my_open_requests' | 'close_open_request'
  | 'list_open_requests' | 'list_open_request_providers' | 'admin_list_appointment_resolutions' | 'admin_decide_appointment_resolution'
  | 'link_appointment_event'>;
type QuoteMutation = Extract<EHubQuoteInput, { action: EHubQuoteMutationAction }>;
type DiscoverableRequest = Omit<Extract<EHubDiscoverableQuoteInput, { action: 'create_discoverable' }>, 'action'>;

export class EHubQuoteClientService {
  private static instance: EHubQuoteClientService;

  public static getInstance(): EHubQuoteClientService {
    return this.instance ??= new EHubQuoteClientService();
  }

  private constructor() {}

  private async request<TResult>(input: EHubQuoteInput): Promise<TResult> {
    const response = await httpsCallable<EHubQuoteInput, TResult>(getFunctions(app), 'manageEHubQuotes')(input);
    return response.data;
  }

  public availability(input: EHubAvailabilityInput): Promise<EHubProviderAvailability> {
    return this.request(input);
  }

  public getSellerQuoteInsights(providerId: string): Promise<EHubSellerQuoteInsights> {
    return this.request({ action: 'seller_quote_insights', providerId });
  }

  public getProvider(providerId: string): Promise<EHubQuoteProvider> {
    return this.request({ action: 'provider', providerId });
  }

  public getInbox(mode: EHubQuotePageMode, cursor?: string): Promise<EHubQuotePage> {
    return this.request({ action: 'list', mode, ...(cursor ? { cursor } : {}) });
  }

  public getDetail(quoteId: string): Promise<EHubQuoteDetail> {
    return this.request({ action: 'detail', quoteId });
  }

  public downloadAttachment(quoteId: string, attachmentId: string): Promise<EHubQuoteFileDownload> {
    return this.request({ action: 'download_attachment', quoteId, attachmentId });
  }

  public getComparison(quoteIds: string[]): Promise<EHubQuoteComparison> {
    return this.request({ action: 'compare', quoteIds });
  }

  public createProject(quoteId: string, expectedRevision: number): Promise<{ projectId: string }> {
    return this.request({ action: 'create_project', quoteId, expectedRevision });
  }

  /** Adds the caller's confirmed appointment to Events (a private draft, or one of their events), or removes the link. */
  public linkAppointmentEvent(input: EHubAppointmentEventInput): Promise<{ eventId: string | null }> {
    return this.request(input);
  }

  /** Resolution actions carry no operation id (they are idempotent by content); the server ignores one if sent. */
  public mutate(input: QuoteMutation & { operationId?: string }): Promise<{ quoteId: string }> {
    return this.request(input);
  }

  // Requests open to eligible providers (EHUB_DISCOVERABLE_QUOTES).
  public createDiscoverable(input: DiscoverableRequest): Promise<{ requestId: string }> {
    return this.request({ action: 'create_discoverable', ...input });
  }

  public getMyOpenRequests(cursor?: string): Promise<EHubOwnOpenQuoteRequestPage> {
    return this.request({ action: 'list_my_open_requests', ...(cursor ? { cursor } : {}) });
  }

  public closeOpenRequest(requestId: string): Promise<{ requestId: string }> {
    return this.request({ action: 'close_open_request', requestId });
  }

  public getOpenRequestProviders(): Promise<EHubOpenRequestProviders> {
    return this.request({ action: 'list_open_request_providers' });
  }

  public getOpenRequests(providerId: string, category?: string, cursor?: string): Promise<EHubOpenQuoteRequestPage> {
    return this.request({ action: 'list_open_requests', providerId, ...(category ? { category } : {}), ...(cursor ? { cursor } : {}) });
  }

  // Missed-appointment resolution administration (EHUB_MISSED_APPOINTMENT_RESOLUTION).
  public getAppointmentResolutions(status: EHubAppointmentResolutionStatus, cursor?: string): Promise<EHubAdminAppointmentResolutionPage> {
    return this.request({ action: 'admin_list_appointment_resolutions', status, ...(cursor ? { cursor } : {}) });
  }

  public decideAppointmentResolution(quoteId: string, outcome: EHubAppointmentResolutionOutcome): Promise<{ quoteId: string }> {
    return this.request({ action: 'admin_decide_appointment_resolution', quoteId, outcome });
  }

  /** Public coarse availability through the ehubApi gateway (EHUB_COARSE_AVAILABILITY). Null when the provider does not share hours or the feature is off. */
  public async getCoarseAvailability(providerId: string): Promise<EHubCoarseAvailability | null> {
    try {
      return await eHubService.request<EHubCoarseAvailability | null>('GET', `/api/ehub/providers/${encodeURIComponent(providerId)}/availability`);
    } catch (error: unknown) {
      if (error instanceof EHubError && error.status === 404) return null;
      throw error;
    }
  }
}

type EHubQuotePageMode = Extract<EHubQuoteInput, { action: 'list' }>['mode'];

export const eHubQuoteClientService = EHubQuoteClientService.getInstance();
