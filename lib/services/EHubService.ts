import AsyncStorage from '@react-native-async-storage/async-storage';
import { appServerService, AppServerError, type AppServerErrorCode } from './AppServerService';
import { LocalCacheService } from './LocalCacheService';
import type {
  EHubCatalogPage, EHubCatalogProduct, EHubEnquiry, EHubEnquiryDraft, EHubEnquiryInput, EHubEnquiryMode, EHubManageableEnquiryStatus,
  EHubOrderRequestInput, EHubOrderRequestOptions, EHubProductDetail, EHubProvider, EHubProviderDetail, EHubProviderFilters, EHubProviderPage, EHubPublicSellerCategory,
} from '@/lib/types/ehubDiscovery';

export type EHubMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type EHubRequestOptions = { query?: string; body?: object; allowEmpty?: boolean };
type GatewayResponse = { status: number; body: unknown };
type RouteBody<TData> = { status?: string; data?: TData; message?: string };
type CacheEntry<TValue> = { value: TValue; cachedAt: number };
type StoredEnquiryDraft = EHubEnquiryDraft & { savedAt: number };
type StoredEnquiryDrafts = { [key: string]: StoredEnquiryDraft };

/** A failed eHub request; status is the website route's HTTP status (404 unpublished, 429 rate limited). */
export class EHubError extends Error {
  public constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'EHubError';
  }
}

const CACHE_TTL_MS = 60_000;
/** Reads are safe to repeat, so a read gives up sooner and is asked once more; a change waits for its one answer. */
const READ_TIMEOUT_MS = 20_000;
const CHANGE_TIMEOUT_MS = 45_000;
const READ_RETRY_DELAY_MS = 700;
const TRANSPORT_FAILURES: AppServerErrorCode[] = ['internal', 'unavailable', 'deadline-exceeded', 'resource-exhausted', 'unknown'];
/** Public E-Hub pages kept on the device, shown at once while the current ones load. */
const SAVED_PAGES_OWNER = 'public';
const SAVED_PAGES_NAMESPACE = 'ehub-public';
const SAVED_PAGE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Every opened provider keeps its page, so the least recent ones are dropped. */
const SAVED_PAGES_LIMIT = 60;
const ENQUIRY_DRAFTS_STORAGE_KEY = 'ehub-enquiry-drafts';
/** Unsent enquiry forms older than this are dropped when the drafts are read back. */
const ENQUIRY_DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const ENQUIRY_DRAFT_WRITE_DELAY_MS = 400;
const ENQUIRY_TYPES: EHubEnquiryDraft['type'][] = ['service', 'availability', 'product', 'general'];

function isStoredEnquiryDraft(value: unknown): value is StoredEnquiryDraft {
  if (!value || typeof value !== 'object') return false;
  const draft = value as Partial<StoredEnquiryDraft>;
  return typeof draft.message === 'string' && typeof draft.savedAt === 'number' && ENQUIRY_TYPES.includes(draft.type as EHubEnquiryDraft['type']);
}
export const EHUB_BUYER_TERMS_URL = 'https://ourlime.com/ehub/terms#buyer';
export const EHUB_PROVIDER_SHARE_BASE_URL = 'https://ourlime.com/ehub/providers/';

/** The website's /ehub/terms anchors; the app's terms screen takes them as ?section=. */
export type EHubTermsSection = 'seller' | 'provider' | 'catalog' | 'buyer' | 'moderation';
const TERMS_SECTIONS: EHubTermsSection[] = ['seller', 'provider', 'catalog', 'buyer', 'moderation'];

export function isEHubTermsSection(value: unknown): value is EHubTermsSection {
  return typeof value === 'string' && TERMS_SECTIONS.includes(value as EHubTermsSection);
}

/** The in-app terms screen route, opened at a section like the website's /ehub/terms#buyer. */
export function getEHubTermsRoute(section?: EHubTermsSection): string {
  return section ? `/ehub/terms?section=${section}` : '/ehub/terms';
}

/**
 * The website's eHub buyer flows (catalog, product detail, provider discovery and profiles, enquiries) through the
 * app's ehubApi function, which runs the same /api/ehub route handlers as the website. The eHub collections are
 * closed to clients in the Firestore rules, so every read goes through the function.
 */
export class EHubService {
  private static instance: EHubService;
  private catalogCache: CacheEntry<EHubCatalogPage> | null = null;
  private providersCache: CacheEntry<EHubProvider[]> | null = null;
  /**
   * Unsent enquiry forms, like the website's browser-stored drafts. Kept in memory and written to AsyncStorage
   * (debounced), so a half-written enquiry survives closing the app.
   */
  private readonly enquiryDrafts = new Map<string, StoredEnquiryDraft>();
  private enquiryDraftsLoad: Promise<void> | null = null;
  /** Keys saved or cleared in this run before the stored drafts were read; the stored copies of these are stale. */
  private readonly touchedEnquiryDraftKeys = new Set<string>();
  private enquiryDraftsWriteTimer: ReturnType<typeof setTimeout> | null = null;

  private constructor() {}

  public static getInstance(): EHubService {
    if (!EHubService.instance) EHubService.instance = new EHubService();
    return EHubService.instance;
  }

  public async getCatalog(force = false, cursor: string | null = null, filterQuery = ''): Promise<EHubCatalogPage> {
    if (!cursor && !filterQuery && !force && this.isFresh(this.catalogCache)) return this.catalogCache.value;
    const query = new URLSearchParams(filterQuery);
    query.set('paged', '1');
    if (cursor) query.set('cursor', cursor);
    else if (!filterQuery) query.set('includeCategories', '1');
    const result = await this.request<EHubCatalogPage | EHubCatalogProduct[]>('GET', '/api/ehub/catalog', { query: query.toString() });
    const page = Array.isArray(result) ? { products: result, nextCursor: null, limited: false } : result;
    if (!cursor && !filterQuery) {
      this.catalogCache = { value: page, cachedAt: Date.now() };
      this.savePage('catalog', page);
    }
    return page;
  }

  /** The unfiltered Shop page this device last loaded. */
  public getSavedCatalog(): Promise<EHubCatalogPage | null> {
    return this.readSavedPage<EHubCatalogPage>('catalog');
  }

  /** null when the product is unpublished or its store or business is no longer active. */
  public async getProduct(productId: string): Promise<EHubProductDetail | null> {
    return this.orNullWhenMissing(this.request<EHubProductDetail>('GET', `/api/ehub/products/${encodeURIComponent(productId)}`));
  }

  public async getProviders(filters: EHubProviderFilters = {}, force = false): Promise<EHubProvider[]> {
    const queryString = this.providerQuery(filters).toString();
    if (!queryString && !force && this.isFresh(this.providersCache)) return this.providersCache.value;
    const providers = await this.request<EHubProvider[]>('GET', '/api/ehub/providers', { query: queryString });
    if (!queryString) {
      this.providersCache = { value: providers, cachedAt: Date.now() };
      this.savePage('providers', providers);
    }
    return providers;
  }

  /** The unfiltered provider list this device last loaded. */
  public getSavedProviders(): Promise<EHubProvider[] | null> {
    return this.readSavedPage<EHubProvider[]>('providers');
  }

  public async getProviderPage(filters: EHubProviderFilters, cursor?: string): Promise<EHubProviderPage> {
    const query = this.providerQuery(filters);
    query.set('paged', '1');
    if (cursor) query.set('cursor', cursor);
    const result = await this.request<EHubProviderPage | EHubProvider[]>('GET', '/api/ehub/providers', { query: query.toString() });
    const page = Array.isArray(result) ? { providers: result, nextCursor: null, limited: false } : result;
    const savedKey = cursor ? null : this.savedDirectoryKey(filters);
    if (savedKey) this.savePage(savedKey, page);
    return page;
  }

  /** The directory's first page as this device last loaded it, for the unfiltered directory and its Type choices. */
  public async getSavedProviderPage(filters: EHubProviderFilters): Promise<EHubProviderPage | null> {
    const savedKey = this.savedDirectoryKey(filters);
    const saved = savedKey ? await this.readSavedPage<EHubProviderPage>(savedKey) : null;
    // Sponsored places run for a set time, so they only ever come from the server.
    return saved ? { ...saved, sponsored: undefined } : null;
  }

  private savedDirectoryKey(filters: EHubProviderFilters): string | null {
    const names = [...this.providerQuery(filters).keys()];
    return names.every((name) => name === 'kind') ? `directory:${filters.kind ?? 'all'}` : null;
  }

  private providerQuery(filters: EHubProviderFilters): URLSearchParams {
    const query = new URLSearchParams();
    if (filters.search?.trim()) query.set('search', filters.search.trim());
    if (filters.category) query.set('category', filters.category);
    if (filters.location) query.set('location', filters.location);
    if (filters.serviceCategory) query.set('serviceCategory', filters.serviceCategory);
    if (filters.area) query.set('area', filters.area);
    if (filters.kind) query.set('kind', filters.kind);
    if (filters.minimumRating !== undefined) query.set('minimumRating', String(filters.minimumRating));
    if (filters.appointmentDate) {
      query.set('appointmentDate', filters.appointmentDate);
      if (filters.appointmentTime) query.set('appointmentTime', filters.appointmentTime);
    } else if (filters.weekday !== undefined) query.set('weekday', String(filters.weekday));
    return query;
  }

  /**
   * Approved seller-entered category labels for the Shop or Discover picker (the website's /api/ehub/categories). Only
   * called while EHUB_SELLER_CATEGORY_DISCOVERY is on; any failure gives an empty list so pickers keep their other names.
   */
  public async getApprovedSellerCategories(scope: 'shop' | 'discover'): Promise<string[]> {
    try {
      const data = await this.request<{ categories?: EHubPublicSellerCategory[] }>('GET', '/api/ehub/categories', { query: `scope=${scope}` });
      return Array.isArray(data?.categories) ? data.categories.map(({ label }) => label).filter((label) => typeof label === 'string' && label.trim().length > 0) : [];
    } catch (error: unknown) {
      console.error('[EHubService.getApprovedSellerCategories] Error:', error instanceof Error ? error.message : 'Unable to load categories');
      return [];
    }
  }

  /** null when the provider or its store is not active. */
  public async getProvider(providerId: string): Promise<EHubProviderDetail | null> {
    const provider = await this.orNullWhenMissing(this.request<EHubProviderDetail>('GET', `/api/ehub/providers/${encodeURIComponent(providerId)}`));
    if (provider) this.savePage(`provider:${providerId}`, provider);
    else void LocalCacheService.getInstance().remove(SAVED_PAGES_OWNER, SAVED_PAGES_NAMESPACE, `provider:${providerId}`);
    return provider;
  }

  /** This provider's page as this device last loaded it. */
  public getSavedProvider(providerId: string): Promise<EHubProviderDetail | null> {
    return this.readSavedPage<EHubProviderDetail>(`provider:${providerId}`);
  }

  public async createEnquiry(input: EHubEnquiryInput): Promise<EHubEnquiry> {
    return this.request<EHubEnquiry>('POST', '/api/ehub/enquiries', { body: input });
  }

  /** The storefront's name and its seller's approved preferred couriers, for the order request form. */
  public async getOrderRequestOptions(storeId: string): Promise<EHubOrderRequestOptions> {
    return this.request<EHubOrderRequestOptions>('GET', '/api/ehub/order-requests', { query: `storeId=${encodeURIComponent(storeId)}` });
  }

  /**
   * Sends one seller an order request (an enquiry of type 'order') for their lines in the cart. The server re-reads
   * prices and stock and checks the courier; no payment is taken and nothing is reserved.
   */
  public async createOrderRequest(input: EHubOrderRequestInput): Promise<EHubEnquiry> {
    return this.request<EHubEnquiry>('POST', '/api/ehub/order-requests', { body: input });
  }

  public async getEnquiries(mode: EHubEnquiryMode): Promise<EHubEnquiry[]> {
    return this.request<EHubEnquiry[]>('GET', '/api/ehub/enquiries', { query: `mode=${mode}` });
  }

  public async updateEnquiry(enquiryId: string, status: EHubManageableEnquiryStatus, responseMessage?: string): Promise<EHubEnquiry> {
    return this.request<EHubEnquiry>('PATCH', '/api/ehub/enquiries', { body: { enquiryId, status, ...(responseMessage ? { responseMessage } : {}) } });
  }

  /** Deletes an enquiry the caller sent while the provider has not read it yet (the website's DELETE /api/ehub/enquiries). */
  public async deleteEnquiry(enquiryId: string): Promise<void> {
    await this.request<undefined>('DELETE', '/api/ehub/enquiries', { query: `enquiryId=${encodeURIComponent(enquiryId)}`, allowEmpty: true });
  }

  /** One draft per provider and context (a product, a service, or "general"), like the website's ehub-enquiry-{provider}-{context} keys. */
  public getEnquiryDraftKey(providerId: string, contextName: string): string {
    return `ehub-enquiry-${providerId}-${encodeURIComponent(contextName || 'general')}`;
  }

  /** The saved unsent form for this key, read back from the device the first time. */
  public async getEnquiryDraft(key: string): Promise<EHubEnquiryDraft | null> {
    await this.loadEnquiryDrafts();
    const draft = this.enquiryDrafts.get(key);
    return draft ? { type: draft.type, message: draft.message, isBuyerAcknowledgementAccepted: draft.isBuyerAcknowledgementAccepted === true } : null;
  }

  public saveEnquiryDraft(key: string, draft: EHubEnquiryDraft): void {
    this.touchedEnquiryDraftKeys.add(key);
    if (!draft.message.trim() && !draft.isBuyerAcknowledgementAccepted) this.enquiryDrafts.delete(key);
    else this.enquiryDrafts.set(key, { ...draft, savedAt: Date.now() });
    this.scheduleEnquiryDraftsWrite();
  }

  public clearEnquiryDraft(key: string): void {
    this.touchedEnquiryDraftKeys.add(key);
    this.enquiryDrafts.delete(key);
    this.scheduleEnquiryDraftsWrite();
  }

  private loadEnquiryDrafts(): Promise<void> {
    if (!this.enquiryDraftsLoad) {
      this.enquiryDraftsLoad = AsyncStorage.getItem(ENQUIRY_DRAFTS_STORAGE_KEY).then((stored) => {
        if (!stored) return;
        const parsed: unknown = JSON.parse(stored);
        if (!parsed || typeof parsed !== 'object') return;
        const oldestAllowed = Date.now() - ENQUIRY_DRAFT_MAX_AGE_MS;
        Object.entries(parsed as StoredEnquiryDrafts).forEach(([key, draft]) => {
          // A draft edited or sent in this run before the read finished is newer than the stored one.
          if (isStoredEnquiryDraft(draft) && draft.savedAt >= oldestAllowed && !this.touchedEnquiryDraftKeys.has(key)) this.enquiryDrafts.set(key, draft);
        });
      }).catch((error: unknown) => {
        console.error('[EHubService.loadEnquiryDrafts] Error:', error instanceof Error ? error.message : 'Unknown error');
      });
    }
    return this.enquiryDraftsLoad;
  }

  private scheduleEnquiryDraftsWrite(): void {
    if (this.enquiryDraftsWriteTimer) clearTimeout(this.enquiryDraftsWriteTimer);
    this.enquiryDraftsWriteTimer = setTimeout(() => {
      this.enquiryDraftsWriteTimer = null;
      // Wait for the first read so drafts stored by an earlier run are not overwritten.
      void this.loadEnquiryDrafts().then(() => {
        const drafts: StoredEnquiryDrafts = {};
        this.enquiryDrafts.forEach((draft, key) => { drafts[key] = draft; });
        return Object.keys(drafts).length ? AsyncStorage.setItem(ENQUIRY_DRAFTS_STORAGE_KEY, JSON.stringify(drafts)) : AsyncStorage.removeItem(ENQUIRY_DRAFTS_STORAGE_KEY);
      }).catch((error: unknown) => {
        console.error('[EHubService.saveEnquiryDrafts] Error:', error instanceof Error ? error.message : 'Unknown error');
      });
    }, ENQUIRY_DRAFT_WRITE_DELAY_MS);
  }

  /** Seller changes show on the public lists straight away instead of after the 60 s cache. */
  public clearCaches(): void {
    this.catalogCache = null;
    this.providersCache = null;
  }

  private savePage<TData>(key: string, data: TData): void {
    const cache = LocalCacheService.getInstance();
    void cache.write(SAVED_PAGES_OWNER, SAVED_PAGES_NAMESPACE, key, data, { expiresAt: Date.now() + SAVED_PAGE_MAX_AGE_MS });
    void cache.prune({ userId: SAVED_PAGES_OWNER, namespace: SAVED_PAGES_NAMESPACE, maximumRecords: SAVED_PAGES_LIMIT });
  }

  private async readSavedPage<TData>(key: string): Promise<TData | null> {
    const saved = await LocalCacheService.getInstance().read<TData>(SAVED_PAGES_OWNER, SAVED_PAGES_NAMESPACE, key);
    return saved && !saved.isExpired ? saved.data : null;
  }

  private isFresh<TValue>(entry: CacheEntry<TValue> | null): entry is CacheEntry<TValue> {
    return entry !== null && Date.now() - entry.cachedAt < CACHE_TTL_MS;
  }

  private async orNullWhenMissing<TData>(request: Promise<TData>): Promise<TData | null> {
    try {
      return await request;
    } catch (error: unknown) {
      if (error instanceof EHubError && error.status === 404) return null;
      throw error;
    }
  }

  /** One /api/ehub route through ehubApi. allowEmpty accepts a success with no data (the delete routes). */
  public async request<TData>(method: EHubMethod, path: string, options: EHubRequestOptions = {}): Promise<TData> {
    const response = await this.callGateway(method, {
      method,
      path,
      ...(options.query ? { query: options.query } : {}),
      ...(options.body ? { body: options.body } : {}),
    });
    const body = (response.body && typeof response.body === 'object' ? response.body : {}) as RouteBody<TData>;
    if (response.status >= 400 || body.status !== 'success' || (body.data === undefined && !options.allowEmpty)) {
      throw new EHubError(this.messageFor(response.status, body.message), response.status);
    }
    return body.data as TData;
  }

  /** A read that got no answer is asked once more: the first try often only woke the server up. */
  private async callGateway(method: EHubMethod, payload: object): Promise<GatewayResponse> {
    const attempts = method === 'GET' ? 2 : 1;
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await appServerService.call<GatewayResponse>('ehubApi', payload, method === 'GET' ? READ_TIMEOUT_MS : CHANGE_TIMEOUT_MS);
      } catch (error: unknown) {
        if (!(error instanceof AppServerError) || !TRANSPORT_FAILURES.includes(error.code)) throw error;
        if (attempt >= attempts) throw new EHubError('E-Hub did not respond. Check your connection and try again.', 504);
        await new Promise((resolve) => setTimeout(resolve, READ_RETRY_DELAY_MS));
      }
    }
  }

  /** The enquiry route returns its error codes lower-cased with spaces (e.g. "message too short"). */
  private messageFor(status: number, message: string | undefined): string {
    if (status === 401) return 'Sign in to continue.';
    if (status === 429) return 'You have sent several enquiries recently. Please try again in an hour.';
    if (message === 'message too short') return 'Your message needs at least 10 characters.';
    if (message === 'invalid recipient') return 'You cannot send an enquiry to your own business.';
    if (message === 'account restricted') return 'Your account cannot send enquiries right now.';
    if (message === 'provider not found') return 'This provider is no longer available.';
    return message ? message.charAt(0).toUpperCase() + message.slice(1) : 'E-Hub could not complete this request.';
  }
}

export const eHubService = EHubService.getInstance();
