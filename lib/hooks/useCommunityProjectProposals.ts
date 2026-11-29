import { getFunctions } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import { httpsCallable } from 'firebase/functions';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommunityProjectProposalInput, CommunityProjectProposalList } from '@/lib/types/communityProjectProposals';

class CommunityProjectProposalClientService {
  private static instance: CommunityProjectProposalClientService;

  public static getInstance(): CommunityProjectProposalClientService {
    return this.instance ??= new CommunityProjectProposalClientService();
  }

  private constructor() {}

  public async request<TResult>(input: CommunityProjectProposalInput): Promise<TResult> {
    const response = await httpsCallable<CommunityProjectProposalInput, TResult>(getFunctions(app), 'manageCommunityProjectProposals')(input);
    return response.data;
  }
}

const service = CommunityProjectProposalClientService.getInstance();

export function useCommunityProjectProposals(communityId: string) {
  const [data, setData] = useState<CommunityProjectProposalList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const generation = useRef(0);
  const working = useRef(false);
  const submission = useRef<{ payload: string; id: string } | null>(null);
  const load = useCallback(async () => {
    const change = ++generation.current;
    setError(null);
    try {
      const value = await service.request<CommunityProjectProposalList>({ action: 'list', communityId, includeWithdrawn: true });
      if (generation.current === change) setData(value);
    } catch (failure: unknown) {
      if (generation.current === change) {
        setData(null);
        setError(failure instanceof Error ? failure.message : 'Unable to load project proposals.');
      }
    }
  }, [communityId]);

  useEffect(() => {
    void load();
    return () => { generation.current += 1; };
  }, [load]);

  async function run(input: CommunityProjectProposalInput): Promise<boolean> {
    if (working.current) return false;
    working.current = true;
    setIsWorking(true);
    setError(null);
    try {
      await service.request(input);
      await load();
      return true;
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Unable to update project proposals.');
      return false;
    } finally {
      working.current = false;
      setIsWorking(false);
    }
  }

  async function submit(title: string, description: string, sourcePostId?: string): Promise<boolean> {
    const payload = JSON.stringify([title, description, sourcePostId]);
    if (submission.current?.payload !== payload) {
      submission.current = { payload, id: `proposal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}` };
    }
    const success = await run({ action: 'submit', communityId, title, description, consent: true, operationId: submission.current.id, ...(sourcePostId ? { sourcePostId } : {}) });
    if (success) submission.current = null;
    return success;
  }

  return { data, error, isWorking, load, run, submit };
}

export const PROPOSAL_STATUS = { pending: 'Awaiting review', approved: 'Approved', declined: 'Declined', withdrawn: 'Withdrawn' } as const;
export const PROPOSAL_CONSENT = 'Community owners and admins can review this proposal. If approved, you will own a private project and Community members will see its name and your credit.';
