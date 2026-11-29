/**
 * "Needs attention" on the signed-in landing views (callable getNeedsAttention). The server returns the next actions the
 * caller may take, grouped by product, at most NEEDS_ATTENTION_ITEM_LIMIT per product; each client turns `target` into
 * its own route. Copies: functions/src/web/shared/types/needsAttention.ts and Ourlime-Mobile/lib/types/needsAttention.ts.
 */
export const NEEDS_ATTENTION_ITEM_LIMIT = 3;
export const NEEDS_ATTENTION_PRODUCTS = ['ehub', 'elearning', 'eprojects'] as const;
export type NeedsAttentionProduct = typeof NEEDS_ATTENTION_PRODUCTS[number];

export type NeedsAttentionTarget =
  /** A quote request: `received` as the provider (send a quote), `sent` as the buyer (review the offer). */
  | { kind: 'quote'; quoteId: string; mode: 'sent' | 'received' }
  /** The provider's enquiry inbox. */
  | { kind: 'enquiries' }
  /** A course's grading queue; `cohortIds` is set for an assistant (the classes they grade). */
  | { kind: 'grading'; courseId: string; courseTitle: string; cohortIds: string[] | null }
  | { kind: 'assignment'; courseId: string; lessonId: string }
  /** A project's deliverables, for a project owner or admin. */
  | { kind: 'deliverables'; projectId: string }
  /** The client and reviewer page of a project, for a named stakeholder reviewer. */
  | { kind: 'projectReview'; projectId: string }
  | { kind: 'task'; projectId: string; taskId: string };

export type NeedsAttentionItem = {
  id: string;
  title: string;
  detail: string;
  /** ISO time an assignment is due, formatted by the client. */
  dueAt?: string;
  /** The day (YYYY-MM-DD) a task was due, formatted by the client as a calendar day. */
  dueDay?: string;
  target: NeedsAttentionTarget;
};

/** `unavailable`: that product could not be read (or its page is restricted); clients hide it like an empty group. */
export type NeedsAttentionGroup =
  | { product: NeedsAttentionProduct; status: 'ready'; items: NeedsAttentionItem[] }
  | { product: NeedsAttentionProduct; status: 'unavailable' };

export type NeedsAttentionInput = { today?: string };
export type NeedsAttentionSummary = { groups: NeedsAttentionGroup[]; generatedAt: string };
