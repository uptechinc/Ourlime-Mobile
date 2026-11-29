/**
 * Certificate reviews after a quiz answer-key correction (manageLearning certificate_reviews /
 * resolve_certificate_review). Staff only: the course's instructor and administrators. A review never changes the
 * certificate on its own; the instructor keeps it (with a note) or revokes it through the certificate's revocation.
 */
export type CertificateReviewStatus = 'open' | 'resolved';
export type CertificateReviewOutcome = 'keep' | 'revoke';
/** How a resolved review closed: a staff decision, or 'certificate_revoked' when the certificate was revoked through its own revocation while the review was open (closed automatically, never chosen). */
export type CertificateReviewResolution = CertificateReviewOutcome | 'certificate_revoked';
/** unaffected: the certificate needs a submitted attempt only; threshold_crossed: a pass mark was crossed; unknown: an older certificate without recorded criteria. */
export type CertificateCriteriaEffect = 'unaffected' | 'threshold_crossed' | 'unknown';
export type CertificateScoreDirection = 'increased' | 'decreased' | 'mixed' | 'unchanged';

export type CertificateReviewAttempt = {
  attemptId: string;
  previousScore: number;
  previousPercent: number | null;
  score: number;
  percent: number | null;
  maxScore: number;
};

export type CertificateReview = {
  id: string;
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  studentId: string;
  studentName: string;
  certificateId: string;
  certificateStatus: 'valid' | 'revoked';
  keyVersion: number;
  correctionId: string;
  correctionReason: string;
  previousBestPercent: number | null;
  newBestPercent: number | null;
  attempts: CertificateReviewAttempt[];
  direction: CertificateScoreDirection;
  criteriaEffect: CertificateCriteriaEffect;
  quizCounted: boolean;
  status: CertificateReviewStatus;
  outcome: CertificateReviewResolution | null;
  note: string;
  createdAt: string | null;
  resolvedAt: string | null;
};

export type CertificateReviewList = { reviews: CertificateReview[]; truncated: boolean };
