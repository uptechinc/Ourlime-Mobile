import type { NeedsAttentionItem, NeedsAttentionProduct, NeedsAttentionSummary, NeedsAttentionTarget } from '@/lib/types/needsAttention';

export type NeedsAttentionSection = { product: NeedsAttentionProduct; label: string; items: NeedsAttentionItem[] };

export const NEEDS_ATTENTION_PRODUCT_LABELS: { readonly [product in NeedsAttentionProduct]: string } = {
  ehub: 'eHub',
  elearning: 'eLearning',
  eprojects: 'eProjects',
};

const segment = (value: string): string => encodeURIComponent(value);

/** The app screen that settles one Needs attention item (the website's matching screens are in its own helper). */
export function needsAttentionRoute(target: NeedsAttentionTarget): string {
  switch (target.kind) {
    case 'quote': return `/ehub/enquiries?tab=quotes&mode=${target.mode}&quote=${segment(target.quoteId)}`;
    case 'enquiries': return '/ehub/enquiries?mode=received';
    case 'grading': {
      const cohorts = target.cohortIds?.length ? `&cohorts=${segment(target.cohortIds.join(','))}` : '';
      return `/eLearning/instructor/grading/${segment(target.courseId)}?title=${segment(target.courseTitle)}${cohorts}`;
    }
    case 'assignment': return `/eLearning/courses/${segment(target.courseId)}/assignment/${segment(target.lessonId)}`;
    case 'deliverables': return `/projectManagement/${segment(target.projectId)}?view=deliverables`;
    case 'projectReview': return `/projectManagement/${segment(target.projectId)}/review`;
    case 'task': return `/projectManagement/${segment(target.projectId)}?task=${segment(target.taskId)}`;
  }
}

/** Product groups that have something to show, in product order; unavailable and empty groups are left out. */
export function needsAttentionSections(summary: NeedsAttentionSummary | null): NeedsAttentionSection[] {
  if (!summary) return [];
  return summary.groups.flatMap((group) => (group.status === 'ready' && group.items.length > 0
    ? [{ product: group.product, label: NEEDS_ATTENTION_PRODUCT_LABELS[group.product], items: group.items.slice(0, 3) }]
    : []));
}

/** The item's detail line with its due time when it has one. */
export function needsAttentionDetail(item: NeedsAttentionItem, locale?: string): string {
  if (item.dueAt) {
    const due = new Date(item.dueAt);
    if (Number.isFinite(due.getTime())) return `${item.detail} · due ${due.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' })}`;
  }
  if (item.dueDay && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDay)) {
    const [year, month, day] = item.dueDay.split('-').map(Number);
    return `${item.detail} · due ${new Date(year, month - 1, day).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}`;
  }
  return item.detail;
}

/** The device's local calendar day, sent so "overdue" matches the day the person sees. */
export function localDayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
