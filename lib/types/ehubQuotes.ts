export type EHubQuoteMode = 'sent' | 'received';
export type EHubQuoteStatus = 'open' | 'accepted' | 'closed';

export const MAX_QUOTE_FILES = 2;
export const QUOTE_FILE_MAX_BYTES = 384 * 1024;
export const QUOTE_FILE_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;

export type EHubQuoteFileType = typeof QUOTE_FILE_TYPES[number];
export type EHubQuoteFileInput = { name: string; contentType: EHubQuoteFileType; base64: string };
export type EHubQuoteFile = { id: string; name: string; contentType: EHubQuoteFileType; size: number };
export type EHubQuoteFileDownload = EHubQuoteFile & { base64: string };

export type EHubQuoteRequestFields = {
  providerId: string;
  category: string;
  area: string;
  timing: string;
  description: string;
  budgetMin?: string;
  budgetMax?: string;
  recipientConfirmed: true;
  attachments?: EHubQuoteFileInput[];
};

export const MAX_QUOTE_PROVIDERS = 3;

export type EHubQuoteResponseFields = {
  scope: string;
  pricing: 'fixed' | 'estimate';
  amount: string;
  expiresOn: string;
  schedule: string;
  inclusions: string;
  exclusions: string;
  terms: string;
};

export type EHubQuoteProvider = { providerId: string; providerName: string; services: string[] };

export const EHUB_APPOINTMENT_DURATIONS = [30, 60, 90, 120] as const;
export type EHubAppointmentDuration = typeof EHUB_APPOINTMENT_DURATIONS[number];
/**
 * bufferBefore and bufferAfter: minutes kept free on the provider's calendar around the appointment, copied from the
 * provider's availability when the time is proposed or confirmed (older records have none).
 */
export type EHubAppointmentSlot = { startsAt: number; duration: EHubAppointmentDuration; bufferBefore?: number; bufferAfter?: number };
export type EHubAppointment = {
  revision: number;
  proposal: (EHubAppointmentSlot & { by: 'buyer' | 'provider' }) | null;
  confirmed: EHubAppointmentSlot | null;
  cancelled: boolean;
};
export type EHubAppointmentOutcome = 'completed' | 'missed';
export type EHubAppointmentOutcomeView = { outcome: EHubAppointmentOutcome | null; revision: number };
export type EHubAppointmentDecision = 'confirm' | 'dismiss_proposal' | 'cancel_booking';

export const EHUB_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export type EHubAvailableDay = { weekday: number; start: number; end: number };
export const EHUB_CLOSED_DATE_LIMIT = 30;
export const EHUB_DATE_HOURS_LIMIT = 30;
export const EHUB_MAX_APPOINTMENT_CAPACITY = 5;
export type EHubDateHours = { date: string; start: number; end: number };
/** bufferBeforeMinutes, bufferAfterMinutes and timeZone: shared/ehubTimeZone.ts (none: no buffers, Trinidad and Tobago time). */
export type EHubProviderAvailability = {
  revision: number; enabled: boolean; hours: EHubAvailableDay[]; closedDates?: string[]; dateHours?: EHubDateHours[]; capacity?: number;
  publishWeeklyHours?: boolean; allowDateDiscovery?: boolean; bufferBeforeMinutes?: number; bufferAfterMinutes?: number; timeZone?: string;
};
export type EHubAvailabilityInput =
  | { action: 'get_availability'; providerId: string }
  | {
    action: 'save_availability'; providerId: string; expectedRevision: number; enabled: boolean; hours: EHubAvailableDay[]; closedDates?: string[];
    dateHours?: EHubDateHours[]; capacity?: number; publishWeeklyHours?: boolean; allowDateDiscovery?: boolean;
    bufferBeforeMinutes?: number; bufferAfterMinutes?: number; timeZone?: string;
  };

export type EHubQuoteInput =
  | EHubAvailabilityInput
  | EHubDiscoverableQuoteInput
  | EHubAppointmentResolutionInput
  | { action: 'seller_quote_insights'; providerId: string }
  | { action: 'provider'; providerId: string }
  | { action: 'list'; mode: EHubQuoteMode; cursor?: string }
  | { action: 'detail'; quoteId: string }
  | { action: 'download_attachment'; quoteId: string; attachmentId: string }
  | { action: 'compare'; quoteIds: string[] }
  | { action: 'propose_appointment'; quoteId: string; operationId: string; expectedRevision: number; day: string; time: string; duration: EHubAppointmentDuration }
  | { action: 'decide_appointment'; quoteId: string; operationId: string; expectedRevision: number; decision: EHubAppointmentDecision }
  | { action: 'record_appointment_outcome'; quoteId: string; operationId: string; expectedAppointmentRevision: number; expectedOutcomeRevision: number; outcome: EHubAppointmentOutcome | null }
  | { action: 'create_project'; quoteId: string; expectedRevision: number }
  | EHubAppointmentEventInput
  | ({ action: 'create'; operationId: string } & EHubQuoteRequestFields)
  | ({ action: 'create_group'; operationId: string; providerIds: string[] } & Omit<EHubQuoteRequestFields, 'providerId'>)
  | ({ action: 'respond'; quoteId: string; operationId: string; expectedRevision: number } & EHubQuoteResponseFields)
  | { action: 'accept'; quoteId: string; operationId: string; expectedRevision: number }
  | { action: 'close'; quoteId: string; operationId: string };

/**
 * Links the caller's confirmed appointment to one of their own Ourlime events: create a private draft event for it,
 * attach an event they organise, or remove the link (the event itself is kept).
 */
export type EHubAppointmentEventInput =
  | { action: 'link_appointment_event'; quoteId: string; mode: 'create' }
  | { action: 'link_appointment_event'; quoteId: string; mode: 'attach'; eventId: string }
  | { action: 'link_appointment_event'; quoteId: string; mode: 'remove' };
/** The caller's own event link. stale: the booking moved or was cancelled after the event was linked. */
export type EHubAppointmentEventLink = { eventId: string; linkedStartsAt: number; stale: boolean };

export type EHubQuoteSummary = {
  id: string;
  providerName: string;
  category: string;
  status: EHubQuoteStatus;
  updatedAt: number;
  attention: 'reply' | 'review' | null;
  appointmentPending?: boolean;
};

export type EHubQuoteRevision = Omit<EHubQuoteResponseFields, 'amount' | 'expiresOn'> & {
  revision: number;
  amountMinor: number;
  expiresAt: number;
  createdAt: number;
  currency: 'TTD';
};

export type EHubQuoteDetail = EHubQuoteSummary & {
  role: 'buyer' | 'provider';
  area: string;
  timing: string;
  description: string;
  budgetMinMinor: number | null;
  budgetMaxMinor: number | null;
  currency: 'TTD';
  acceptedRevision: number | null;
  acceptedAt: number | null;
  revisions: EHubQuoteRevision[];
  attachments?: EHubQuoteFile[];
  projectLink?: { id: string | null };
  relatedOffers?: EHubQuoteSummary[];
  appointment?: EHubAppointment;
  calendarUid?: string;
  providerHours?: EHubAvailableDay[];
  providerClosedDates?: string[];
  providerDateHours?: EHubDateHours[];
  yourAppointmentOutcome?: EHubAppointmentOutcomeView;
  appointmentCompleted?: boolean;
  /** Present only while EHUB_MISSED_APPOINTMENT_RESOLUTION is enabled and a resolution exists. */
  appointmentResolution?: EHubAppointmentResolutionView;
  /** Present only while the resolution flag is enabled and this participant may open one now. */
  appointmentResolutionDeadline?: number;
  /** The provider's time zone for appointment days and times (none: Trinidad and Tobago time). */
  providerTimeZone?: string;
  /** The caller's own Ourlime event for this appointment. */
  appointmentEvent?: EHubAppointmentEventLink;
};

export type EHubQuotePage = { items: EHubQuoteSummary[]; cursor: string | null };
export type EHubQuoteComparison = {
  items: (Pick<EHubQuoteSummary, 'id' | 'providerName' | 'category'> & { offer: EHubQuoteRevision })[];
};
export type EHubSellerQuoteInsights = {
  awaitingResponse: number;
  offersSent: number;
  accepted: number;
  closed: number;
  limited: boolean;
};

/**
 * Discoverable quote requests (server flag EHUB_DISCOVERABLE_QUOTES, off by default).
 * Eligible providers see the request details but never the buyer's identity, contact details or attachments.
 */
export const MAX_DISCOVERABLE_RESPONSES = 5;
export const DISCOVERABLE_REQUEST_DAYS = 14;
export const OPEN_REQUEST_PAGE_SIZE = 20;
export type EHubQuoteAudience = 'directed' | 'discoverable';
export type EHubOpenQuoteRequest = {
  id: string;
  category: string;
  area: string;
  timing: string;
  description: string;
  budgetMinMinor: number | null;
  budgetMaxMinor: number | null;
  currency: 'TTD';
  createdAt: number;
  expiresAt: number;
  responded: boolean;
};
export type EHubOpenQuoteRequestPage = { items: EHubOpenQuoteRequest[]; cursor: string | null };
export type EHubOwnOpenQuoteRequest = Pick<EHubOpenQuoteRequest, 'id' | 'category' | 'area' | 'createdAt' | 'expiresAt'> & {
  status: EHubQuoteStatus;
  responseCount: number;
};
export type EHubOwnOpenQuoteRequestPage = { items: EHubOwnOpenQuoteRequest[]; cursor: string | null };
export type EHubDiscoverableQuoteInput =
  | ({ action: 'create_discoverable'; operationId: string; audienceConfirmed: true } & Omit<EHubQuoteRequestFields, 'providerId' | 'attachments'>)
  | { action: 'list_my_open_requests'; cursor?: string }
  | { action: 'close_open_request'; requestId: string }
  | { action: 'list_open_request_providers' }
  | { action: 'list_open_requests'; providerId: string; category?: string; cursor?: string }
  | ({ action: 'respond_open_request'; requestId: string; providerId: string; operationId: string } & EHubQuoteResponseFields);

/** The caller's own active service storefronts that can browse open requests. */
export type EHubOpenRequestProviders = { items: EHubQuoteProvider[] };

/**
 * Missed-appointment resolution (server flag EHUB_MISSED_APPOINTMENT_RESOLUTION, off by default). Outcomes stay
 * private two-party records; when both participants record "missed", or they disagree, either may ask an
 * administrator to decide. No payments, penalties or account consequences follow from a decision.
 */
export const APPOINTMENT_RESOLUTION_DAYS = 14;
export const APPOINTMENT_RESOLUTION_STATEMENT_MAX = 1000;
export const APPOINTMENT_RESOLUTION_PAGE_SIZE = 20;
export const EHUB_APPOINTMENT_RESOLUTION_OUTCOMES = ['completed', 'missed_by_buyer', 'missed_by_provider', 'no_fault'] as const;
export type EHubAppointmentResolutionOutcome = typeof EHUB_APPOINTMENT_RESOLUTION_OUTCOMES[number];
export type EHubAppointmentResolutionStatus = 'open' | 'resolved';
/** Stored on the quote document as `appointmentResolution`. The deciding administrator is kept only in an admin audit record. */
export type EHubAppointmentResolutionRecord = {
  status: EHubAppointmentResolutionStatus;
  outcome?: EHubAppointmentResolutionOutcome;
  openedBy: 'buyer' | 'provider';
  openedAt: number;
  decidedAt?: number;
  appointmentRevision: number;
};
export type EHubAppointmentResolutionView = {
  status: EHubAppointmentResolutionStatus;
  outcome: EHubAppointmentResolutionOutcome | null;
  openedByYou: boolean;
  openedAt: number;
  decidedAt: number | null;
  /** Only your own statement is returned; the other participant's statement is seen by administrators only. */
  yourStatement: string | null;
  canAddStatement: boolean;
};
export type EHubAdminAppointmentResolution = {
  quoteId: string;
  category: string;
  providerName: string;
  status: EHubAppointmentResolutionStatus;
  outcome: EHubAppointmentResolutionOutcome | null;
  openedBy: 'buyer' | 'provider';
  openedAt: number;
  decidedAt: number | null;
  appointment: EHubAppointmentSlot;
  outcomes: { buyer: EHubAppointmentOutcome | null; provider: EHubAppointmentOutcome | null };
  statements: { buyer: { text: string; at: number } | null; provider: { text: string; at: number } | null };
};
export type EHubAdminAppointmentResolutionPage = { items: EHubAdminAppointmentResolution[]; cursor: string | null };
export type EHubAppointmentResolutionInput =
  | { action: 'open_appointment_resolution'; quoteId: string; expectedAppointmentRevision: number; statement: string }
  | { action: 'add_appointment_resolution_statement'; quoteId: string; statement: string }
  | { action: 'admin_list_appointment_resolutions'; status: EHubAppointmentResolutionStatus; cursor?: string }
  | { action: 'admin_decide_appointment_resolution'; quoteId: string; outcome: EHubAppointmentResolutionOutcome };

/**
 * Coarse availability (server flag EHUB_COARSE_AVAILABILITY, off by default): a public, participant-free summary of
 * the next 14 days for a provider who shares advertised hours. It never includes booking times, counts or quote IDs,
 * and it is not a booking guarantee.
 */
export const COARSE_AVAILABILITY_DAYS = 14;
export type EHubCoarseDayStatus = 'open' | 'limited' | 'full' | 'closed';
export type EHubCoarseAvailability = { days: { date: string; status: EHubCoarseDayStatus }[]; generatedAt: number };

export type EHubQuoteResult = EHubSellerQuoteInsights | EHubProviderAvailability | EHubQuotePage | EHubQuoteDetail | EHubQuoteProvider | EHubQuoteComparison | { quoteId: string } | { projectId: string } | { eventId: string | null } | EHubQuoteFileDownload
  | EHubOpenQuoteRequestPage | EHubOwnOpenQuoteRequestPage | { requestId: string } | EHubOpenRequestProviders | EHubAdminAppointmentResolutionPage;
