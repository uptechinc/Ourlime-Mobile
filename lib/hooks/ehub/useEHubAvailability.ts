import { useEffect, useRef, useState } from 'react';
import { eHubQuoteClientService } from '@/lib/services/EHubQuoteClientService';
import type { EHubAvailableDay, EHubDateHours, EHubProviderAvailability } from '@/lib/types/ehubQuotes';

export function useEHubAvailability(providerId: string) {
  const [draft, setDraft] = useState<EHubProviderAvailability | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const running = useRef(false);
  useEffect(() => {
    let active = true;
    void eHubQuoteClientService.availability({ action: 'get_availability', providerId })
      .then((result) => { if (active) setDraft(result); })
      .catch((failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : 'Availability could not load.'); });
    return () => { active = false; };
  }, [providerId, reload]);

  function refresh() {
    setDraft(null);
    setSaved(false);
    setError('');
    setReload((value) => value + 1);
  }

  function updateDay(weekday: number, window: Pick<EHubAvailableDay, 'start' | 'end'> | null) {
    setSaved(false);
    setDraft((current) => current ? {
      ...current, hours: [...current.hours.filter((day) => day.weekday !== weekday), ...(window ? [{ weekday, ...window }] : [])],
    } : null);
  }

  function setDateClosed(date: string, closed: boolean) {
    setSaved(false);
    setDraft((current) => {
      if (!current) return null;
      const dates = (current.closedDates ?? []).filter((value) => value !== date);
      return { ...current, closedDates: closed ? [...dates, date].sort() : dates,
        dateHours: closed ? current.dateHours?.filter((entry) => entry.date !== date) : current.dateHours };
    });
  }

  function setDateHours(date: string, window: Pick<EHubDateHours, 'start' | 'end'> | null) {
    setSaved(false);
    setDraft((current) => {
      if (!current) return null;
      const existing = (current.dateHours ?? []).filter((entry) => entry.date !== date);
      return {
        ...current, dateHours: window ? [...existing, { date, ...window }].sort((left, right) => left.date.localeCompare(right.date)) : existing,
        closedDates: window ? current.closedDates?.filter((value) => value !== date) : current.closedDates,
      };
    });
  }

  function setPublishWeeklyHours(publishWeeklyHours: boolean) {
    setSaved(false);
    setDraft((current) => current ? { ...current, publishWeeklyHours } : null);
  }

  function setAllowDateDiscovery(allowDateDiscovery: boolean) {
    setSaved(false);
    setDraft((current) => current ? { ...current, allowDateDiscovery } : null);
  }

  /** Buffers kept free around each appointment and the time zone the hours are read in (shared/ehubTimeZone.ts). */
  function setBookingRules(rules: Partial<Pick<EHubProviderAvailability, 'bufferBeforeMinutes' | 'bufferAfterMinutes' | 'timeZone'>>) {
    setSaved(false);
    setDraft((current) => current ? { ...current, ...rules } : null);
  }

  function setCapacity(capacity: number) {
    setSaved(false);
    setDraft((current) => current ? { ...current, capacity } : null);
  }

  function toggleEnabled(enabled: boolean) {
    setSaved(false);
    setDraft((current) => current ? { ...current, enabled } : null);
  }

  async function save() {
    if (!draft || running.current) return;
    running.current = true;
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      const { enabled, hours, revision, closedDates = [], dateHours = [], capacity = 1, publishWeeklyHours = false, allowDateDiscovery = false, bufferBeforeMinutes, bufferAfterMinutes, timeZone } = draft;
      setDraft(await eHubQuoteClientService.availability({
        action: 'save_availability', providerId, expectedRevision: revision, enabled, hours, closedDates, dateHours, capacity, publishWeeklyHours, allowDateDiscovery,
        // Left out when never set, so the server keeps its defaults (no buffers, Trinidad and Tobago time).
        ...(bufferBeforeMinutes !== undefined ? { bufferBeforeMinutes } : {}),
        ...(bufferAfterMinutes !== undefined ? { bufferAfterMinutes } : {}),
        ...(timeZone ? { timeZone } : {}),
      }));
      setSaved(true);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Availability could not be saved.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  const valid = draft?.hours.every(({ start, end }) => start < end) ?? false;
  return { draft, error, busy, saved, valid, refresh, updateDay, setDateClosed, setDateHours, setPublishWeeklyHours, setAllowDateDiscovery, setCapacity, setBookingRules, toggleEnabled, save };
}
