import { useRef, useState } from 'react';
import { eHubService } from '@/lib/services/EHubService';
import { MAX_QUOTE_PROVIDERS } from '@/lib/types/ehubQuotes';
import type { EHubProvider } from '@/lib/types/ehubDiscovery';

export function useEHubQuoteRecipients(providerId: string, viewerId: string | undefined) {
  const [selected, setSelected] = useState<EHubProvider[]>([]);
  const [results, setResults] = useState<EHubProvider[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const version = useRef(0);

  function reset() {
    version.current += 1;
    setSelected([]);
    setResults(null);
    setBusy(false);
    setError(null);
  }

  async function search(query: string, category: string) {
    const request = ++version.current;
    setBusy(true);
    setError(null);
    try {
      const providers = await eHubService.getProviders({ search: query.trim() || category, kind: 'professional' });
      if (version.current !== request) return;
      const categoryKey = category.trim().toLocaleLowerCase('en-TT');
      setResults(providers.filter((provider) =>
        provider.id !== providerId && provider.ownerId !== viewerId && provider.offersServices
        && provider.services.some((service) => service.trim().toLocaleLowerCase('en-TT') === categoryKey)).slice(0, 8));
    } catch {
      if (version.current === request) {
        setResults(null);
        setError('Unable to search for providers. Try again.');
      }
    } finally {
      if (version.current === request) setBusy(false);
    }
  }

  function toggle(provider: EHubProvider) {
    setSelected((previous) => previous.some((item) => item.id === provider.id)
      ? previous.filter((item) => item.id !== provider.id)
      : previous.length < MAX_QUOTE_PROVIDERS - 1 ? [...previous, provider] : previous);
  }

  return { selected, results, busy, error, toggle, search, reset };
}
