import { describe, expect, mock, test } from 'bun:test';

let responses = [];
const requests = [];
mock.module('@/lib/firebaseConfig', () => ({ app: {}, auth: { currentUser: { uid: 'teacher-1' } }, db: {}, storage: {} }));
mock.module('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => async (request) => { requests.push(request); return { data: responses.shift() ?? {} }; } }));
mock.module('./NativeSessionService', () => ({ nativeSessionService: { assertOwner: () => undefined, ensure: async () => undefined } }));

const { certificateReviewService, decodeCertificateReview, formatReviewPercent, CRITERIA_EFFECT_TEXT, REVIEW_RESOLUTION_PILL } = await import('./CertificateReviewService.ts');

describe('CertificateReviewService', () => {
  test('decodes a review and falls back safely on unknown values', () => {
    const review = decodeCertificateReview({
      id: 'r1', studentName: 'Ana', certificateStatus: 'weird', criteriaEffect: 'nope', direction: 'increased', status: 'open',
      previousBestPercent: 50, newBestPercent: 100, attempts: [{ attemptId: 'a1', previousScore: 1, score: 2, maxScore: 2 }, { score: 2 }],
    });
    expect(review.certificateStatus).toBe('valid');
    expect(review.criteriaEffect).toBe('unknown');
    expect(review.direction).toBe('increased');
    expect(review.attempts.length).toBe(1);
    expect(review.outcome).toBeNull();
    expect(decodeCertificateReview({ id: 'r2', status: 'resolved', outcome: 'certificate_revoked' }).outcome).toBe('certificate_revoked');
    expect(decodeCertificateReview({ id: 'r3', status: 'resolved', outcome: 'bogus' }).outcome).toBeNull();
    expect(REVIEW_RESOLUTION_PILL.certificate_revoked.label).toBe('Closed: certificate revoked');
    expect(decodeCertificateReview({})).toBeNull();
    expect(formatReviewPercent(null)).toBe('—');
    expect(formatReviewPercent(66.6)).toBe('67%');
    expect(CRITERIA_EFFECT_TEXT.unaffected).toMatch(/not a pass mark/);
  });

  test('lists and resolves through manageLearning', async () => {
    responses = [{ reviews: [{ id: 'r1' }, { nope: true }], truncated: true }, { review: { id: 'r1', status: 'resolved', outcome: 'keep', note: 'Fine.' } }];
    const listed = await certificateReviewService.list('c1', 'all');
    expect(listed.reviews.length).toBe(1);
    expect(listed.truncated).toBe(true);
    expect(requests[0]).toEqual({ action: 'certificate_reviews', courseId: 'c1', status: 'all' });
    const resolved = await certificateReviewService.resolve('r1', 'keep', '  Fine.  ');
    expect(resolved.outcome).toBe('keep');
    expect(requests[1]).toEqual({ action: 'resolve_certificate_review', reviewId: 'r1', outcome: 'keep', note: 'Fine.' });
    responses = [{}];
    await expect(certificateReviewService.resolve('r1', 'revoke', 'x')).rejects.toThrow(/not confirmed/);
  });
});
