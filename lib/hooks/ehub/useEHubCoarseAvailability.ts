import { useEffect, useState } from 'react';
import { eHubQuoteClientService } from '@/lib/services/EHubQuoteClientService';
import type { EHubCoarseAvailability } from '@/lib/types/ehubQuotes';

type CoarseAvailabilityState = { status: 'idle' | 'loading' | 'ready' | 'error'; data: EHubCoarseAvailability | null };

/** Loads a provider's public 14-day availability summary while `enabled` (the coarseAvailability flag) is on. */
export function useEHubCoarseAvailability(providerId: string, enabled: boolean) {
  const [state, setState] = useState<CoarseAvailabilityState>({ status: 'idle', data: null });
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!enabled || !providerId) {
      setState({ status: 'idle', data: null });
      return;
    }
    let active = true;
    setState({ status: 'loading', data: null });
    eHubQuoteClientService.getCoarseAvailability(providerId)
      .then((data) => { if (active) setState({ status: 'ready', data }); })
      .catch((error: unknown) => {
        console.error('[useEHubCoarseAvailability] Error:', error instanceof Error ? error.message : 'Unable to load availability');
        if (active) setState({ status: 'error', data: null });
      });
    return () => { active = false; };
  }, [enabled, providerId, reload]);
  return { ...state, retry: () => setReload((value) => value + 1) };
}
