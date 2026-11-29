import { useCallback, useEffect, useRef, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import { nativeSessionService } from '@/lib/services/NativeSessionService';
import type { CommunitySourceConsentInput, CommunitySourceConsentResult, CommunitySourceConsentStatus, CommunitySourceRequestList } from '@/lib/types/communitySourceConsent';

export const SOURCE_REQUEST_STATUS: { [status in CommunitySourceConsentStatus]: string } = {
  pending: 'Awaiting the author', accepted: 'Linked', declined: 'Declined', withdrawn: 'Withdrawn', expired: 'Expired', revoked: 'Link removed',
};

async function call(input: CommunitySourceConsentInput, userId: string): Promise<CommunitySourceConsentResult> {
  await nativeSessionService.ensure(userId);
  const result = await httpsCallable<CommunitySourceConsentInput, CommunitySourceConsentResult>(getFunctions(app), 'manageCommunityTaskConversion')(input);
  nativeSessionService.assertOwner(userId);
  return result.data;
}

/** Requests to link Community discussions as project task sources: ones you received (to answer) and ones you sent. */
export function useCommunitySourceRequests(communityId: string, userId: string) {
  const [data, setData] = useState<CommunitySourceRequestList | null>(null);
  const [error, setError] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const generation = useRef(0);
  const working = useRef(false);

  const load = useCallback(async () => {
    const change = ++generation.current;
    setError('');
    try {
      const value = await call({ action: 'list_source_requests', communityId }, userId);
      if (generation.current === change && 'incoming' in value) { setData(value); setUnavailable(false); }
    } catch (failure: unknown) {
      if (generation.current !== change) return;
      const code = typeof failure === 'object' && failure && 'code' in failure ? String(failure.code) : '';
      // Not a member and nothing to answer: the panel stays hidden.
      if (code.endsWith('not-found')) { setData(null); setUnavailable(true); return; }
      setError(failure instanceof Error ? failure.message : 'Unable to load source requests.');
    }
  }, [communityId, userId]);

  useEffect(() => {
    void load();
    return () => { generation.current += 1; };
  }, [load]);

  const run = async (input: CommunitySourceConsentInput): Promise<CommunitySourceConsentResult | null> => {
    if (working.current) return null;
    working.current = true;
    setIsWorking(true);
    setError('');
    try {
      const result = await call(input, userId);
      await load();
      return result;
    } catch (failure: unknown) {
      console.error('[useCommunitySourceRequests.run] Error:', failure);
      await load();
      setError(failure instanceof Error ? failure.message : 'The request could not be updated.');
      return null;
    } finally {
      working.current = false;
      setIsWorking(false);
    }
  };

  return { data, error, isWorking, unavailable, load, run };
}
