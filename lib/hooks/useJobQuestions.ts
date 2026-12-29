import { useCallback, useEffect, useState } from 'react';
import { JobsService, type JobRecord } from '@/lib/job/JobsService';

type JobQuestion = NonNullable<JobRecord['questions']>[number];
type UseJobQuestionsResult = { questions: JobQuestion[]; isLoading: boolean; hasFailed: boolean; retry: () => void };

const jobsService = JobsService.getInstance();

/**
 * Screening questions for the job being applied to. Job lists no longer read every job's questions,
 * so they load here when the form opens, unless the job already carries them.
 */
export function useJobQuestions(jobId: string, providedQuestions: JobQuestion[] | undefined, enabled: boolean): UseJobQuestionsResult {
  const [loaded, setLoaded] = useState<{ jobId: string; questions: JobQuestion[] } | null>(null);
  const [failedJobId, setFailedJobId] = useState('');
  const hasFailed = failedJobId === jobId;
  const needsLoad = enabled && !providedQuestions && !hasFailed && loaded?.jobId !== jobId;

  useEffect(() => {
    if (!needsLoad) return;
    let isCurrent = true;
    jobsService.fetchQuestions(jobId)
      .then((questions) => { if (isCurrent) setLoaded({ jobId, questions }); })
      .catch((error: unknown) => {
        // The form can't be sent without knowing the questions, so it offers to try again.
        console.error('[useJobQuestions] Error:', error);
        if (isCurrent) setFailedJobId(jobId);
      });
    return () => { isCurrent = false; };
  }, [jobId, needsLoad]);

  /** Reads the questions again, after a failed read or when the poster may have changed them. */
  const retry = useCallback(() => { setFailedJobId(''); setLoaded(null); }, []);

  if (providedQuestions) return { questions: providedQuestions, isLoading: false, hasFailed: false, retry };
  return { questions: loaded?.jobId === jobId ? loaded.questions : [], isLoading: needsLoad, hasFailed, retry };
}
