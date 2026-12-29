import { useCallback, useEffect, useState } from 'react';
import { auth } from '@/lib/firebaseConfig';
import { JobsService, type JobsAccess } from '@/lib/job/JobsService';
import { jobApplicationService } from '@/lib/services/JobApplicationService';

const jobsService = JobsService.getInstance();
const UNKNOWN_ACCESS: JobsAccess = { verificationStatus: 'not_started', postingBlock: '', applyingBlock: '' };

export type JobsViewer = {
  userId: string;
  verificationStatus: string;
  isVerified: boolean;
  /** Why an administrator stopped this member from posting or applying; '' when they may. */
  postingBlock: string;
  applyingBlock: string;
  appliedJobIds: Set<string>;
  isViewerLoaded: boolean;
  markApplied: (jobId: string) => void;
  refreshViewer: () => Promise<void>;
};

/**
 * What the Jobs screens need to know about the signed-in user: identity verification (posting and applying are
 * gated on it, like the website) and the jobs already applied to. Saved jobs live in the saved store (SaveButton).
 */
export function useJobsViewer(): JobsViewer {
  const userId = auth.currentUser?.uid ?? '';
  const [access, setAccess] = useState<JobsAccess>(UNKNOWN_ACCESS);
  const [appliedJobIds, setAppliedJobIds] = useState<Set<string>>(new Set());
  const [isViewerLoaded, setIsViewerLoaded] = useState(false);

  const refreshViewer = useCallback(async () => {
    if (!userId) { setIsViewerLoaded(true); return; }
    const [nextAccess, applied] = await Promise.all([
      jobsService.getJobsAccess(userId),
      jobApplicationService.getAppliedJobIds(userId),
    ]);
    setAccess(nextAccess);
    setAppliedJobIds(applied);
    setIsViewerLoaded(true);
  }, [userId]);

  useEffect(() => { void refreshViewer(); }, [refreshViewer]);

  const markApplied = useCallback((jobId: string) => {
    setAppliedJobIds((current) => new Set(current).add(jobId));
  }, []);

  return { userId, ...access, isVerified: access.verificationStatus === 'verified', appliedJobIds, isViewerLoaded, markApplied, refreshViewer };
}
