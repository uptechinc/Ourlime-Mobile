export type FeedVideoStep = 'wait' | 'relaxBuffer' | 'fail';

/** After this long without a new frame, the small buffer is the likely cause. */
export const RELAX_BUFFER_AFTER_MS = 4000;
/** After this long without a new frame, the viewer is told and can try again. */
export const FAIL_AFTER_MS = 20000;

/** What to do for a video that should be playing but has not moved for `waitedMs`. */
export function nextFeedVideoStep(waitedMs: number, canRelaxBuffer: boolean): FeedVideoStep {
  if (waitedMs >= FAIL_AFTER_MS) return 'fail';
  return canRelaxBuffer && waitedMs >= RELAX_BUFFER_AFTER_MS ? 'relaxBuffer' : 'wait';
}
