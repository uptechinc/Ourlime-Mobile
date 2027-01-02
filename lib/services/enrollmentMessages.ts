import { serverMessage } from '@/lib/services/TeachingWorkflowService';

/** The callable's error as a sentence the learner can act on (never just a console line). */
export function enrollErrorMessage(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : '';
  const message = error instanceof Error ? error.message : '';
  // Class problems (full, closed, a class is required) come back in words the learner can act on.
  if (code.endsWith('failed-precondition') && /class/i.test(message)) return serverMessage(error, 'This class cannot be joined right now.');
  if (/payment/i.test(message)) return 'Payments are unavailable for this course in the app.';
  // A required course not completed yet (and other refusals) come back in words the learner can act on.
  if (code.endsWith('failed-precondition')) return serverMessage(error, 'Enrollment could not be completed. Please try again.');
  if (code.endsWith('not-found')) return 'This course is no longer available for enrollment.';
  if (code.endsWith('permission-denied') || code.endsWith('unauthenticated')) return 'E-Learning is not available for your account right now.';
  if (code.endsWith('unavailable') || code.endsWith('deadline-exceeded') || /network/i.test(message)) return 'You appear to be offline. Check your connection and try again.';
  if (/could not be confirmed/i.test(message)) return 'Your enrollment was sent but could not be confirmed yet. Pull down to refresh.';
  return 'Enrollment could not be completed. Please try again.';
}
