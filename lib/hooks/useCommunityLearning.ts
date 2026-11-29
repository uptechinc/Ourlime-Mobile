import { getFunctions } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import { httpsCallable } from 'firebase/functions';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommunityLearningChange, CommunityLearningCourse, CommunityLearningInput, CommunityLearningState } from '@/lib/types/communityLearning';

class CommunityLearningClientService {
  private static instance: CommunityLearningClientService;

  public static getInstance(): CommunityLearningClientService {
    return this.instance ??= new CommunityLearningClientService();
  }

  private constructor() {}

  public async request<TResult>(input: CommunityLearningInput): Promise<TResult> {
    const response = await httpsCallable<CommunityLearningInput, TResult>(getFunctions(app), 'manageCommunityLearning')(input);
    return response.data;
  }
}

const service = CommunityLearningClientService.getInstance();

export function useCommunityLearning(communityId: string) {
  const [data, setData] = useState<CommunityLearningState | null>(null);
  const [courses, setCourses] = useState<CommunityLearningCourse[] | null>(null);
  const [cohorts, setCohorts] = useState<CommunityLearningCourse[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const generation = useRef(0);
  const working = useRef(false);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setIsLoading(true);
    setError(null);
    try {
      const result = await service.request<CommunityLearningState>({ action: 'list', communityId });
      if (generation.current === current) setData(result);
    } catch (failure: unknown) {
      if (generation.current === current) {
        setData(null);
        setError(failure instanceof Error ? failure.message : 'Unable to load Community learning.');
      }
    } finally {
      if (generation.current === current) setIsLoading(false);
    }
  }, [communityId]);

  useEffect(() => {
    void load();
    return () => { generation.current += 1; };
  }, [load]);

  async function run(input: CommunityLearningInput): Promise<boolean> {
    if (working.current) return false;
    working.current = true;
    setIsWorking(true);
    setError(null);
    setNotice(null);
    try {
      if (input.action === 'courses') {
        setCohorts(null);
        setCourses(await service.request<CommunityLearningCourse[]>(input));
      } else if (input.action === 'cohorts') {
        setCohorts(await service.request<CommunityLearningCourse[]>(input));
      } else {
        const change = await service.request<CommunityLearningChange>(input);
        // Another instructor's course that needs approval: nothing is linked until they answer.
        if (input.action === 'link' && change.pending) setNotice('Request sent. The course appears here once its instructor approves it.');
        await load();
      }
      return true;
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Unable to update Community learning.');
      return false;
    } finally {
      working.current = false;
      setIsWorking(false);
    }
  }

  return { data, courses, cohorts, isLoading, isWorking, error, notice, load, run };
}
