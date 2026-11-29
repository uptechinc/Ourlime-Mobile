import { useEffect, useState } from 'react';
import { eHubService } from '@/lib/services/EHubService';
import { EHUB_FEATURES_OFF, type EHubFeatureState } from '@/lib/utils/ehubFeatureFlags';

let cached: Promise<EHubFeatureState> | null = null;

/** Loads /api/ehub/features through ehubApi once per app session. Any failure (or an older server) reads as "everything off". */
export function loadEHubFeatures(): Promise<EHubFeatureState> {
  cached ??= eHubService.request<Record<string, unknown>>('GET', '/api/ehub/features')
    .then((data) => Object.fromEntries(Object.keys(EHUB_FEATURES_OFF).map((name) => [name, data?.[name] === true])) as EHubFeatureState)
    .catch((error: unknown) => {
      console.error('[loadEHubFeatures] Error:', error instanceof Error ? error.message : 'Unable to load eHub features');
      cached = null;
      return EHUB_FEATURES_OFF;
    });
  return cached;
}

/** The eHub feature flags, all off until the server says otherwise. `ready` turns true once the answer arrives. */
export function useEHubFeatures(): { features: EHubFeatureState; ready: boolean } {
  const [state, setState] = useState<{ features: EHubFeatureState; ready: boolean }>({ features: EHUB_FEATURES_OFF, ready: false });
  useEffect(() => {
    let active = true;
    void loadEHubFeatures().then((features) => { if (active) setState({ features, ready: true }); });
    return () => { active = false; };
  }, []);
  return state;
}
