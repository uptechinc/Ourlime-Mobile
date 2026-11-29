import { useEffect, useRef, useState } from 'react';
import { eHubQuoteClientService } from '@/lib/services/EHubQuoteClientService';
import { getEHubQuoteErrorMessage } from '@/lib/hooks/ehub/useEHubQuotes';
import type { EHubOpenQuoteRequest, EHubOwnOpenQuoteRequest, EHubQuoteProvider, EHubQuoteRequestFields, EHubQuoteResponseFields } from '@/lib/types/ehubQuotes';

const newOperationId = (prefix: string) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;

/** Keeps one operation id per identical payload, so a retry after a dropped connection cannot send the request twice. */
function useOperationId(prefix: string) {
  const current = useRef<{ payload: string; id: string } | null>(null);
  return {
    for(payload: unknown): string {
      const key = JSON.stringify(payload);
      if (current.current?.payload !== key) current.current = { payload: key, id: newOperationId(prefix) };
      return current.current.id;
    },
    clear() { current.current = null; },
  };
}

export type EHubDiscoverableFields = Omit<EHubQuoteRequestFields, 'providerId' | 'recipientConfirmed' | 'attachments'>;

/** Sends a request that eligible providers can find. Resolves to the request id, or null with `error` set. */
export function useEHubDiscoverableRequest() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const operation = useOperationId('open');
  const running = useRef(false);
  async function send(fields: EHubDiscoverableFields): Promise<string | null> {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const { requestId } = await eHubQuoteClientService.createDiscoverable({
        ...fields, audienceConfirmed: true, recipientConfirmed: true, operationId: operation.for(fields),
      });
      operation.clear();
      return requestId;
    } catch (failure: unknown) {
      setError(getEHubQuoteErrorMessage(failure));
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { send, busy, error };
}

/** The buyer's own open requests, newest first, with paging and a close action. */
export function useEHubMyOpenRequests() {
  const [items, setItems] = useState<EHubOwnOpenQuoteRequest[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const running = useRef(false);

  useEffect(() => {
    let active = true;
    setItems(null);
    setError('');
    eHubQuoteClientService.getMyOpenRequests()
      .then((page) => { if (active) { setItems(page.items); setCursor(page.cursor); } })
      .catch((failure: unknown) => { if (active) { setItems([]); setError(getEHubQuoteErrorMessage(failure)); } });
    return () => { active = false; };
  }, [reload]);

  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (failure: unknown) {
      setError(getEHubQuoteErrorMessage(failure));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const loadMore = () => run(async () => {
    if (!cursor) return;
    const page = await eHubQuoteClientService.getMyOpenRequests(cursor);
    setItems((current) => {
      const seen = new Set((current ?? []).map((item) => item.id));
      return [...(current ?? []), ...page.items.filter((item) => !seen.has(item.id))];
    });
    setCursor(page.cursor);
  });

  const close = (requestId: string) => run(async () => {
    setNotice('');
    await eHubQuoteClientService.closeOpenRequest(requestId);
    setItems((current) => current?.map((item) => item.id === requestId ? { ...item, status: 'closed' } : item) ?? null);
    setNotice('Request closed. Providers can no longer send offers for it.');
  });

  return { items, cursor, busy, error, notice, loadMore, close, refresh: () => setReload((value) => value + 1) };
}

/** A provider's view of requests open to eligible providers, for one of their storefronts and optionally one service. */
export function useEHubProviderOpenRequests() {
  const [providers, setProviders] = useState<EHubQuoteProvider[] | null>(null);
  const [providerId, setProviderId] = useState('');
  const [category, setCategory] = useState('');
  const [items, setItems] = useState<EHubOpenQuoteRequest[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const running = useRef(false);
  const operation = useOperationId('offer');

  useEffect(() => {
    let active = true;
    eHubQuoteClientService.getOpenRequestProviders()
      .then(({ items: own }) => { if (active) { setProviders(own); setProviderId((current) => current || own[0]?.providerId || ''); } })
      .catch((failure: unknown) => { if (active) { setProviders([]); setError(getEHubQuoteErrorMessage(failure)); } });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!providerId) return;
    let active = true;
    setItems(null);
    setError('');
    eHubQuoteClientService.getOpenRequests(providerId, category || undefined)
      .then((page) => { if (active) { setItems(page.items); setCursor(page.cursor); } })
      .catch((failure: unknown) => { if (active) { setItems([]); setCursor(null); setError(getEHubQuoteErrorMessage(failure)); } });
    return () => { active = false; };
  }, [providerId, category, reload]);

  async function loadMore() {
    if (running.current || !cursor || !providerId) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const page = await eHubQuoteClientService.getOpenRequests(providerId, category || undefined, cursor);
      setItems((current) => {
        const seen = new Set((current ?? []).map((item) => item.id));
        return [...(current ?? []), ...page.items.filter((item) => !seen.has(item.id))];
      });
      setCursor(page.cursor);
    } catch (failure: unknown) {
      setError(getEHubQuoteErrorMessage(failure));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  /** Sends the provider's first quote for a request. Resolves to the new quote id, or null with `error` set. */
  async function respond(requestId: string, fields: EHubQuoteResponseFields): Promise<string | null> {
    if (running.current || !providerId) return null;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const payload = { action: 'respond_open_request' as const, requestId, providerId, ...fields };
      const { quoteId } = await eHubQuoteClientService.mutate({ ...payload, operationId: operation.for(payload) });
      operation.clear();
      setItems((current) => current?.map((item) => item.id === requestId ? { ...item, responded: true } : item) ?? null);
      return quoteId;
    } catch (failure: unknown) {
      setError(getEHubQuoteErrorMessage(failure));
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const provider = providers?.find((item) => item.providerId === providerId) ?? null;
  return {
    providers, provider, providerId, category, items, cursor, busy, error, loadMore, respond,
    selectProvider: (id: string) => { setProviderId(id); setCategory(''); },
    selectCategory: setCategory,
    refresh: () => setReload((value) => value + 1),
  };
}
