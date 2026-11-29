import { useEffect, useRef, useState } from 'react';
import { eHubQuoteClientService, type EHubQuoteMutationAction } from '@/lib/services/EHubQuoteClientService';
import type { EHubQuoteComparison, EHubQuoteDetail, EHubQuoteInput, EHubQuoteMode, EHubQuotePage, EHubQuoteProvider, EHubQuoteRevision } from '@/lib/types/ehubQuotes';

type EHubQuoteMutation = Extract<EHubQuoteInput, { action: EHubQuoteMutationAction }>;
type WithoutOperation<TInput> = TInput extends EHubQuoteMutation ? Omit<TInput, 'operationId'> : never;
export type EHubQuoteCommand = WithoutOperation<EHubQuoteMutation>;
type EHubQuoteView =
  | { kind: 'detail'; data: EHubQuoteDetail }
  | { kind: 'provider'; data: EHubQuoteProvider }
  | { kind: 'inbox'; data: EHubQuotePage };

type EHubQuotesOptions = { mode: EHubQuoteMode; quoteId?: string; providerId?: string };

const TRANSPORT_FAILURES = ['functions/internal', 'functions/unavailable', 'functions/deadline-exceeded', 'functions/unknown'];

/** Server refusals carry a readable message; transport failures get a retry hint instead of a bare code such as "internal". */
export function getEHubQuoteErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' && TRANSPORT_FAILURES.includes(error.code)) {
    return 'EHub could not be reached. Check your connection, then try again.';
  }
  return error instanceof Error && error.message ? error.message : 'Unable to load EHub quotes. Try again.';
}

const getErrorMessage = getEHubQuoteErrorMessage;

export function useEHubQuotes({ mode, quoteId, providerId }: EHubQuotesOptions) {
  const [view, setView] = useState<EHubQuoteView | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const running = useRef(false);
  const request = useRef<{ payload: string; operationId: string } | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    async function load() {
      try {
        const next: EHubQuoteView = quoteId
          ? { kind: 'detail', data: await eHubQuoteClientService.getDetail(quoteId) }
          : providerId
            ? { kind: 'provider', data: await eHubQuoteClientService.getProvider(providerId) }
            : { kind: 'inbox', data: await eHubQuoteClientService.getInbox(mode) };
        if (active) setView(next);
      } catch (failure: unknown) {
        if (active) {
          setView(null);
          setError(getErrorMessage(failure));
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void load();
    return () => { active = false; };
  }, [mode, providerId, quoteId, reload]);

  async function loadMore(): Promise<void> {
    if (running.current || view?.kind !== 'inbox' || !view.data.cursor) return;
    running.current = true;
    setIsBusy(true);
    setError(null);
    try {
      const next = await eHubQuoteClientService.getInbox(mode, view.data.cursor);
      const seen = new Set(view.data.items.map((item) => item.id));
      setView({ kind: 'inbox', data: { items: [...view.data.items, ...next.items.filter((item) => !seen.has(item.id))], cursor: next.cursor } });
    } catch (failure: unknown) {
      setError(getErrorMessage(failure));
    } finally {
      running.current = false;
      setIsBusy(false);
    }
  }

  async function compare(quoteIds: string[]): Promise<EHubQuoteComparison | null> {
    if (running.current) return null;
    running.current = true;
    setIsBusy(true);
    setError(null);
    try {
      return await eHubQuoteClientService.getComparison(quoteIds);
    } catch (failure: unknown) {
      setError(getErrorMessage(failure));
      return null;
    } finally {
      running.current = false;
      setIsBusy(false);
    }
  }

  async function createProject(quoteId: string, revision: number): Promise<string | null> {
    if (running.current) return null;
    running.current = true;
    setIsBusy(true);
    setError(null);
    try {
      return (await eHubQuoteClientService.createProject(quoteId, revision)).projectId;
    } catch (failure: unknown) {
      setError(getErrorMessage(failure));
      return null;
    } finally {
      running.current = false;
      setIsBusy(false);
    }
  }

  async function mutate(command: EHubQuoteCommand): Promise<string | null> {
    if (running.current) return null;
    running.current = true;
    setIsBusy(true);
    setError(null);
    const payload = JSON.stringify(command);
    if (request.current?.payload !== payload) {
      const operationId = `quote_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
      request.current = { payload, operationId };
    }
    try {
      const result = await eHubQuoteClientService.mutate({ ...command, operationId: request.current.operationId });
      request.current = null;
      return result.quoteId;
    } catch (failure: unknown) {
      setError(getErrorMessage(failure));
      return null;
    } finally {
      running.current = false;
      setIsBusy(false);
    }
  }

  return { view, isLoading, isBusy, error, loadMore, mutate, compare, createProject, refresh: () => setReload((current) => current + 1) };
}

export const QUOTE_REQUEST_FIELDS = [
  { name: 'area', label: 'Approximate area', maxLength: 150 },
  { name: 'timing', label: 'Requested timing', maxLength: 200 },
  { name: 'description', label: 'Description', maxLength: 2500 },
  { name: 'budgetMin', label: 'Minimum budget (TTD, optional)', maxLength: 10 },
  { name: 'budgetMax', label: 'Maximum budget (TTD, optional)', maxLength: 10 },
] as const;

export const QUOTE_RESPONSE_FIELDS = [
  { name: 'scope', label: 'Scope of work', maxLength: 2500, required: true },
  { name: 'amount', label: 'Amount (TTD)', maxLength: 10, required: true },
  { name: 'schedule', label: 'Proposed schedule', maxLength: 300, required: true },
  { name: 'inclusions', label: 'Inclusions (optional)', maxLength: 1000, required: false },
  { name: 'exclusions', label: 'Exclusions (optional)', maxLength: 1000, required: false },
  { name: 'terms', label: 'Terms (optional)', maxLength: 1500, required: false },
] as const;

export const QUOTE_STATUS_LABELS = { open: 'Open', accepted: 'Accepted', closed: 'Closed' } as const;

export function formatQuoteMoney(amountMinor: number): string {
  return new Intl.NumberFormat('en-TT', { style: 'currency', currency: 'TTD', currencyDisplay: 'code' }).format(amountMinor / 100);
}

export function formatQuoteDate(timestamp: number): string {
  return new Intl.DateTimeFormat('en-TT', { dateStyle: 'medium', timeZone: 'America/Port_of_Spain' }).format(timestamp);
}

export function getQuoteComparisonFields(offer: EHubQuoteRevision) {
  return [
    { label: 'Price', value: `${formatQuoteMoney(offer.amountMinor)} · ${offer.pricing === 'fixed' ? 'Fixed price' : 'Estimate'}` },
    { label: 'Expires', value: formatQuoteDate(offer.expiresAt) },
    { label: 'Scope', value: offer.scope },
    { label: 'Schedule', value: offer.schedule },
    { label: 'Inclusions', value: offer.inclusions || '—' },
    { label: 'Exclusions', value: offer.exclusions || '—' },
    { label: 'Terms', value: offer.terms || '—' },
  ];
}
