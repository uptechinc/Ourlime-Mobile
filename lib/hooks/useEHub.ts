import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { eHubService } from '@/lib/services/EHubService';
import type {
  EHubCatalogPage, EHubEnquiry, EHubEnquiryMode, EHubManageableEnquiryStatus, EHubProductDetail,
  EHubOrderRequestOptions, EHubProvider, EHubProviderDetail, EHubProviderFilters, EHubProviderPage,
} from '@/lib/types/ehubDiscovery';

export type EHubResource<TData> = {
  data: TData | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

function readError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Loads one eHub resource, ignores answers that arrive after the inputs changed, and keeps the last data while
 * refreshing. load receives force=true on pull-to-refresh so cached lists are fetched again. readSaved gives the copy
 * this device last loaded, shown until the current one arrives.
 */
function useEHubResource<TData>(load: ((force: boolean) => Promise<TData>) | null, fallbackError: string, delayMs = 0, readSaved: (() => Promise<TData | null>) | null = null): EHubResource<TData> {
  const [data, setData] = useState<TData | null>(null);
  const [isLoading, setIsLoading] = useState(load !== null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);
  /** Whether the server has answered for the current inputs. */
  const hasAnswerRef = useRef(false);

  const run = useCallback(async (force: boolean): Promise<void> => {
    if (!load) { setIsLoading(false); return; }
    const requestId = ++requestRef.current;
    if (force) setIsRefreshing(true); else setIsLoading(true);
    try {
      const nextData = await load(force);
      if (requestId !== requestRef.current) return;
      hasAnswerRef.current = true;
      setData(nextData);
      setError(null);
    } catch (loadError: unknown) {
      if (requestId !== requestRef.current) return;
      console.error('[useEHubResource] Error:', readError(loadError, fallbackError));
      setError(readError(loadError, fallbackError));
    } finally {
      if (requestId === requestRef.current) { setIsLoading(false); setIsRefreshing(false); }
    }
  }, [fallbackError, load]);

  useEffect(() => {
    hasAnswerRef.current = false;
    setError(null);
    setIsRefreshing(false);
    setIsLoading(load !== null);
    const timer = delayMs > 0 ? setTimeout(() => void run(false), delayMs) : undefined;
    if (timer === undefined) void run(false);
    let isWaiting = true;
    const startedRequest = requestRef.current;
    if (load && readSaved) void readSaved().then((saved) => {
      // Only while the first answer is still on its way (or failed); a newer answer is never replaced.
      if (!saved || !isWaiting || requestRef.current !== startedRequest) return;
      setData((current) => (hasAnswerRef.current ? current : saved));
      setIsLoading(false);
    });
    return () => {
      isWaiting = false;
      clearTimeout(timer);
      requestRef.current += 1;
    };
  }, [delayMs, load, readSaved, run]);

  const refresh = useCallback(() => run(true), [run]);
  return { data, isLoading, isRefreshing, error, refresh };
}

export function useEHubCatalog(filterQuery: string | null = '') {
  const load = useCallback(async (force: boolean) => ({
    filterQuery,
    page: await eHubService.getCatalog(force, null, filterQuery ?? ''),
  }), [filterQuery]);
  const readSaved = useCallback(async () => {
    const saved = await eHubService.getSavedCatalog();
    return saved ? { filterQuery: '', page: saved } : null;
  }, []);
  const first = useEHubResource(filterQuery === null ? null : load, 'E-Hub catalog products are temporarily unavailable.', filterQuery ? 250 : 0, filterQuery === '' ? readSaved : null);
  const firstPage = filterQuery !== null && first.data?.filterQuery === filterQuery ? first.data.page : null;
  const [continuation, setContinuation] = useState<{ firstPage: EHubCatalogPage; page: EHubCatalogPage } | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const pendingPage = useRef<object | null>(null);
  const page = continuation && continuation.firstPage === firstPage ? continuation.page : firstPage;

  useEffect(() => {
    setPageError(null);
    setIsLoadingMore(false);
    return () => { pendingPage.current = null; };
  }, [filterQuery]);
  const refresh = async () => {
    pendingPage.current = null;
    setIsLoadingMore(false);
    setPageError(null);
    await first.refresh();
  };
  const loadMore = async () => {
    if (!firstPage || filterQuery === null || !page?.nextCursor || first.isRefreshing || pendingPage.current) return;
    const request = {};
    pendingPage.current = request;
    setIsLoadingMore(true);
    setPageError(null);
    try {
      const next = await eHubService.getCatalog(false, page.nextCursor, filterQuery);
      if (pendingPage.current !== request) return;
      const known = new Set(page.products.map(({ id }) => id));
      setContinuation({ firstPage, page: { ...next, products: [...page.products, ...next.products.filter(({ id }) => !known.has(id))] } });
    } catch (error: unknown) {
      if (pendingPage.current === request) setPageError(readError(error, 'Unable to load more products. Please try again.'));
    } finally {
      if (pendingPage.current === request) {
        pendingPage.current = null;
        setIsLoadingMore(false);
      }
    }
  };

  return { ...first, data: page?.products ?? null, categoryNames: firstPage?.categoryNames, isLoading: first.isLoading || (!firstPage && !first.error),
    hasMore: Boolean(page?.nextCursor), limited: Boolean(page?.limited), isLoadingMore, pageError, loadMore, refresh };
}

/** Typing in the search box waits 250 ms before asking the server, like the website's discovery page. */
export function useEHubProviders(filters: EHubProviderFilters = {}): EHubResource<EHubProvider[]> {
  const { search, category, location, kind, minimumRating, weekday, appointmentDate, appointmentTime } = filters;
  const load = useCallback((force: boolean) => eHubService.getProviders({ search, category, location, kind, minimumRating, weekday, appointmentDate, appointmentTime }, force),
    [appointmentDate, appointmentTime, category, kind, location, minimumRating, search, weekday]);
  const isFiltered = Boolean(search || category || location || kind || minimumRating !== undefined || weekday !== undefined || appointmentDate || appointmentTime);
  return useEHubResource(load, 'Storefronts and professionals are temporarily unavailable.', search ? 250 : 0, isFiltered ? null : readSavedProviders);
}

const readSavedProviders = () => eHubService.getSavedProviders();

export function useEHubProviderDirectory(filters: EHubProviderFilters) {
  const { search, category, location, serviceCategory, area, kind, minimumRating, weekday, appointmentDate, appointmentTime } = filters;
  const activeFilters = useMemo(() => ({ search, category, location, serviceCategory, area, kind, minimumRating, weekday, appointmentDate, appointmentTime }),
    [search, category, location, serviceCategory, area, kind, minimumRating, weekday, appointmentDate, appointmentTime]);
  const load = useCallback(async () => ({ filters: activeFilters, page: await eHubService.getProviderPage(activeFilters) }), [activeFilters]);
  const readSaved = useCallback(async () => {
    const saved = await eHubService.getSavedProviderPage(activeFilters);
    return saved ? { filters: activeFilters, page: saved } : null;
  }, [activeFilters]);
  const first = useEHubResource(load, 'Storefronts and professionals are temporarily unavailable.', search ? 250 : 0, search ? null : readSaved);
  const firstPage = first.data?.filters === activeFilters ? first.data.page : null;
  const [continuation, setContinuation] = useState<{ firstPage: EHubProviderPage; page: EHubProviderPage } | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const pending = useRef<object | null>(null);
  const page = continuation && continuation.firstPage === firstPage ? continuation.page : firstPage;

  useEffect(() => {
    setPageError(null);
    setIsLoadingMore(false);
    return () => { pending.current = null; };
  }, [activeFilters]);

  const refresh = async () => {
    pending.current = null;
    setIsLoadingMore(false);
    setPageError(null);
    await first.refresh();
  };
  const loadMore = async () => {
    if (!firstPage || !page?.nextCursor || first.isRefreshing || pending.current) return;
    const request = {};
    pending.current = request;
    setIsLoadingMore(true);
    setPageError(null);
    try {
      const next = await eHubService.getProviderPage(activeFilters, page.nextCursor);
      if (pending.current !== request) return;
      const byId = new Map(page.providers.map((provider) => [provider.id, provider]));
      next.providers.forEach((provider) => byId.set(provider.id, provider));
      setContinuation({ firstPage, page: { ...next, providers: [...byId.values()] } });
    } catch (error: unknown) {
      if (pending.current === request) setPageError(readError(error, 'Unable to load more providers. Please try again.'));
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setIsLoadingMore(false);
      }
    }
  };
  // The sponsored row (EHUB_SPONSORED_DISCLOSURES) comes only with the first page and never mixes into the organic list.
  return { ...first, data: page?.providers ?? null, sponsored: firstPage?.sponsored ?? [], isLoading: first.isLoading || (!firstPage && !first.error),
    hasMore: Boolean(page?.nextCursor), limited: Boolean(page?.limited), isLoadingMore, pageError, loadMore, refresh };
}

export function useEHubProduct(productId: string | undefined): EHubResource<EHubProductDetail | null> {
  const load = useCallback(() => eHubService.getProduct(productId ?? ''), [productId]);
  return useEHubResource(productId ? load : null, 'E-Hub could not load this product right now. Please try again.');
}

export function useEHubProvider(providerId: string | undefined): EHubResource<EHubProviderDetail | null> {
  const load = useCallback(() => eHubService.getProvider(providerId ?? ''), [providerId]);
  const readSaved = useCallback(() => eHubService.getSavedProvider(providerId ?? ''), [providerId]);
  return useEHubResource(providerId ? load : null, 'E-Hub could not load this provider right now. Please try again.', 0, providerId ? readSaved : null);
}

/** The storefront's couriers for the order request form; nothing loads until a storefront is chosen. */
export function useEHubOrderRequestOptions(storeId: string | null): EHubResource<EHubOrderRequestOptions> {
  const load = useCallback(() => eHubService.getOrderRequestOptions(storeId ?? ''), [storeId]);
  return useEHubResource(storeId ? load : null, "E-Hub could not load this seller's delivery options. Please try again.");
}

export type EHubEnquiriesResource = EHubResource<EHubEnquiry[]> & {
  update: (enquiryId: string, status: EHubManageableEnquiryStatus, responseMessage?: string) => Promise<void>;
  /** Deletes a sent enquiry the provider has not read yet. */
  remove: (enquiryId: string) => Promise<void>;
};

/** The signed-in member's sent or received enquiries; nothing loads while signed out. */
export function useEHubEnquiries(userId: string | null, mode: EHubEnquiryMode): EHubEnquiriesResource {
  const load = useCallback(() => eHubService.getEnquiries(mode), [mode]);
  const resource = useEHubResource(userId ? load : null, 'Unable to load enquiries.');
  const [updates, setUpdates] = useState<{ [enquiryId: string]: EHubEnquiry }>({});
  const [removedIds, setRemovedIds] = useState<string[]>([]);

  useEffect(() => { setUpdates({}); setRemovedIds([]); }, [resource.data]);

  const update = useCallback(async (enquiryId: string, status: EHubManageableEnquiryStatus, responseMessage?: string) => {
    const updatedEnquiry = await eHubService.updateEnquiry(enquiryId, status, responseMessage);
    setUpdates((current) => ({ ...current, [enquiryId]: updatedEnquiry }));
  }, []);

  const remove = useCallback(async (enquiryId: string) => {
    await eHubService.deleteEnquiry(enquiryId);
    setRemovedIds((current) => [...current, enquiryId]);
  }, []);

  const data = resource.data ? resource.data.filter((enquiry) => !removedIds.includes(enquiry.id)).map((enquiry) => updates[enquiry.id] ?? enquiry) : null;
  return { ...resource, data, update, remove };
}
