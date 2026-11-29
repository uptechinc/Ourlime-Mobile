import type { DeliverableReviewRecord, OutcomeCredit, OutcomeCreditStatus, ProjectOutcome, ReviewedEvidence } from '@/lib/types/project';

/**
 * Pure rules for retained review records and contributor consent (mirror of the website
 * lib/projects/ProjectImpactRules.ts; the server contracts are functions/src/ProjectDeliverableService.ts and
 * ProjectOutcomeService.ts). Decoders are tolerant: older records without these fields read as empty.
 */
type Source = { [key: string]: unknown };

const object = (value: unknown): Source => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : {});
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);

/** projects/{p}/deliverables/{d}.reviews: decisions, oldest first, each with the evidence it covered. */
export function decodeReviewRecords(value: unknown): DeliverableReviewRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): DeliverableReviewRecord[] => {
    const item = object(entry);
    if (item.decision !== 'accepted' && item.decision !== 'changes_requested') return [];
    const evidence = (Array.isArray(item.evidence) ? item.evidence : []).flatMap((raw): ReviewedEvidence[] => {
      const piece = object(raw); const id = text(piece.id);
      if (!id) return [];
      const url = text(piece.url);
      return [{ id, kind: piece.kind === 'file' ? 'file' : 'link', name: text(piece.name) || 'Evidence', ...(url ? { url } : {}) }];
    });
    return [{
      decision: item.decision, note: text(item.note), decidedBy: text(item.decidedBy), decidedRole: item.decidedRole === 'stakeholder' ? 'stakeholder' : 'manager',
      decidedAt: text(item.decidedAt), revision: count(item.revision), selfApproved: item.selfApproved === true, criteriaCount: count(item.criteriaCount), evidence,
    }];
  });
}

/** Evidence of the current version that a recorded decision did not see (added after it), by ID. */
export function evidenceAddedSince(record: DeliverableReviewRecord, currentEvidenceIds: readonly string[]): string[] {
  const seen = new Set(record.evidence.map((item) => item.id));
  return currentEvidenceIds.filter((id) => !seen.has(id));
}

/** One line describing what a decision covered, e.g. "Version 2: 3 pieces of evidence, 4 criteria". */
export function reviewedVersionLabel(record: { revision: number; criteriaCount: number; evidence: readonly { id: string }[] }): string {
  const evidence = record.evidence.length === 1 ? '1 piece of evidence' : `${record.evidence.length} pieces of evidence`;
  const criteria = record.criteriaCount === 1 ? '1 criterion' : `${record.criteriaCount} criteria`;
  return `Version ${record.revision}: ${evidence}${record.criteriaCount ? `, ${criteria}` : ''}`;
}

/** projects/{p}/outcomes/{o}.credits; malformed entries are dropped. */
export function decodeOutcomeCredits(value: unknown): { [uid: string]: OutcomeCredit } {
  const result: { [uid: string]: OutcomeCredit } = {};
  for (const [uid, raw] of Object.entries(object(value))) {
    const entry = object(raw);
    const status: OutcomeCreditStatus | null = entry.status === 'pending' || entry.status === 'consented' || entry.status === 'declined' ? entry.status : null;
    if (!status || !/^[A-Za-z0-9_-]+$/.test(uid)) continue;
    result[uid] = { status, requestedBy: text(entry.requestedBy), requestedAt: text(entry.requestedAt), respondedAt: text(entry.respondedAt) };
  }
  return result;
}

export type OutcomePreview = { summary: string; results: string; deliverables: string[]; contributorIds: string[]; waitingCount: number };

/**
 * What a public impact page could show today, if one existed: the summary, results and accepted deliverable titles,
 * and only contributors who consented and are still accepted members. Who benefited and lessons learned stay with the
 * team (they can describe people or sensitive community details). Nothing here is published.
 */
export function outcomePreview(outcome: Pick<ProjectOutcome, 'summary' | 'results' | 'acceptedDeliverables' | 'credits'>, isAcceptedMember: (uid: string) => boolean): OutcomePreview {
  const entries = Object.entries(outcome.credits);
  return {
    summary: outcome.summary,
    results: outcome.results,
    deliverables: outcome.acceptedDeliverables.map((item) => item.title).filter(Boolean),
    contributorIds: entries.filter(([uid, credit]) => credit.status === 'consented' && isAcceptedMember(uid)).map(([uid]) => uid),
    waitingCount: entries.filter(([, credit]) => credit.status === 'pending').length,
  };
}

/** The signed-in person's credit on an outcome, or null when they are not named. */
export function myCredit(credits: { [uid: string]: OutcomeCredit }, uid: string): OutcomeCredit | null {
  return uid && credits[uid] ? credits[uid] : null;
}
