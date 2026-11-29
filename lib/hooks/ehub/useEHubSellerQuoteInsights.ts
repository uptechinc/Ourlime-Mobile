import { useEffect, useRef, useState } from 'react';
import { auth } from '@/lib/firebaseConfig';
import { eHubQuoteClientService } from '@/lib/services/EHubQuoteClientService';
import type { EHubSellerQuoteInsights } from '@/lib/types/ehubQuotes';

export function useEHubSellerQuoteInsights(providerId: string, userId: string) {
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState<EHubSellerQuoteInsights | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(0);
  useEffect(() => () => { pending.current += 1; }, []);

  const load = async () => {
    const generation = ++pending.current;
    setStats(null);
    setBusy(true);
    setError('');
    try {
      if (!userId || auth.currentUser?.uid !== userId) throw new Error('Sign in to see storefront quote activity.');
      const next = await eHubQuoteClientService.getSellerQuoteInsights(providerId);
      if (generation !== pending.current || auth.currentUser?.uid !== userId) return;
      setStats(next);
    } catch (cause: unknown) {
      if (generation === pending.current) setError(cause instanceof Error ? cause.message : 'Quote activity could not be loaded.');
    } finally {
      if (generation === pending.current) setBusy(false);
    }
  };

  const toggle = () => {
    setOpen(!open);
    if (!open) void load();
    else { pending.current += 1; setStats(null); setBusy(false); }
  };
  return { open, stats, busy, error, load, toggle };
}
