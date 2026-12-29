import type { ProjectStatus } from '@/lib/types/project';

/**
 * Which project status changes the app offers, and when a reason is needed. A copy of the website's
 * functions/src/ProjectLifecycleRules.ts, which the server enforces; keep the two in step.
 */
export type ProjectTransitionKind = 'launch' | 'pause' | 'resume' | 'complete' | 'archive' | 'restore' | 'reopen' | 'cancel';

export const PROJECT_TRANSITION_REASON_LIMIT = 500;

/** Wave 2: statuses in which the team can still add and change work. */
export const PROJECT_WRITABLE_STATUSES: readonly ProjectStatus[] = ['draft', 'active'];
const STATUSES: readonly ProjectStatus[] = ['draft', 'active', 'paused', 'completed', 'archived', 'cancelled'];

const TRANSITIONS: { [from in ProjectStatus]: readonly ProjectStatus[] } = {
  draft: ['active', 'cancelled', 'archived'],
  active: ['paused', 'completed', 'cancelled', 'archived'],
  paused: ['active', 'completed', 'cancelled', 'archived'],
  completed: ['active', 'archived'],
  archived: ['active'],
  cancelled: ['active'],
};

export type ProjectTransitionCopy = {
  menuLabel: string;
  title: string;
  description: string;
  confirmLabel: string;
  doneMessage: string;
  reasonLabel: string;
  tone: 'success' | 'warning' | 'danger';
};

const COPY: { [kind in ProjectTransitionKind]: ProjectTransitionCopy } = {
  launch: { menuLabel: 'Start project', title: 'Start this project?', confirmLabel: 'Start project', doneMessage: 'Project started', reasonLabel: 'Note for the team (optional)', tone: 'success',
    description: 'The project leaves draft and becomes active. Planned tasks and milestones stay as they are.' },
  pause: { menuLabel: 'Pause project', title: 'Pause this project?', confirmLabel: 'Pause', doneMessage: 'Project paused', reasonLabel: 'Note for the team (optional)', tone: 'warning',
    description: 'Nobody can add or change tasks or milestones while it is paused. You can resume it at any time.' },
  resume: { menuLabel: 'Resume project', title: 'Resume this project?', confirmLabel: 'Resume', doneMessage: 'Project resumed', reasonLabel: 'Note for the team (optional)', tone: 'success',
    description: 'The team can add and change tasks and milestones again.' },
  complete: { menuLabel: 'Mark as completed', title: 'Mark as completed?', confirmLabel: 'Mark completed', doneMessage: 'Project marked as completed', reasonLabel: 'Completion note (optional)', tone: 'success',
    description: 'The project becomes read-only. You can reopen it later if more work comes up.' },
  cancel: { menuLabel: 'Cancel project', title: 'Cancel this project?', confirmLabel: 'Cancel project', doneMessage: 'Project cancelled', reasonLabel: 'Why are you cancelling it?', tone: 'danger',
    description: 'Work becomes read-only and the reason is recorded in project activity.' },
  archive: { menuLabel: 'Archive project', title: 'Archive this project?', confirmLabel: 'Archive', doneMessage: 'Project archived', reasonLabel: 'Note for the team (optional)', tone: 'warning',
    description: 'The project becomes read-only for everyone and moves out of active work. Nothing is deleted, and you can restore it later.' },
  restore: { menuLabel: 'Restore project', title: 'Restore this project?', confirmLabel: 'Restore', doneMessage: 'Project restored', reasonLabel: 'Note for the team (optional)', tone: 'success',
    description: 'The project becomes active again and the team can add and change work.' },
  reopen: { menuLabel: 'Reopen project', title: 'Reopen this project?', confirmLabel: 'Reopen', doneMessage: 'Project reopened', reasonLabel: 'Why are you reopening it?', tone: 'success',
    description: 'The project becomes active again and the team can add and change work.' },
};

export class ProjectLifecycleRules {
  /** A stored status, with the legacy 'on-hold' read as 'paused'; null for deleted or unknown values. */
  public read(value: unknown): ProjectStatus | null {
    if (value === 'on-hold' || value === 'on_hold') return 'paused';
    return typeof value === 'string' && (STATUSES as readonly string[]).includes(value) ? value as ProjectStatus : null;
  }

  /** The team can add and change work (draft or active). */
  public isWritable(status: unknown): boolean {
    const read = this.read(status);
    return read !== null && PROJECT_WRITABLE_STATUSES.includes(read);
  }

  public targets(from: ProjectStatus): ProjectStatus[] {
    return [...(TRANSITIONS[from] ?? [])];
  }

  public canTransition(from: ProjectStatus, to: ProjectStatus): boolean {
    return this.targets(from).includes(to);
  }

  /** Cancellation and reopening closed work require a reason. Archiving can be undone, so a note is optional there. */
  public reasonRequired(from: ProjectStatus, to: ProjectStatus): boolean {
    return to === 'cancelled' || ((from === 'completed' || from === 'cancelled') && to === 'active');
  }

  public kind(from: ProjectStatus, to: ProjectStatus): ProjectTransitionKind {
    if (to === 'archived') return 'archive';
    if (to === 'cancelled') return 'cancel';
    if (to === 'completed') return 'complete';
    if (to === 'paused') return 'pause';
    if (from === 'draft') return 'launch';
    if (from === 'archived') return 'restore';
    if (from === 'completed' || from === 'cancelled') return 'reopen';
    return 'resume';
  }

  public copy(from: ProjectStatus, to: ProjectStatus): ProjectTransitionCopy {
    return COPY[this.kind(from, to)];
  }

  /** Display name for a status. */
  public label(status: ProjectStatus): string {
    return status === 'draft' ? 'Draft' : status === 'paused' ? 'Paused' : status === 'completed' ? 'Completed' : status === 'archived' ? 'Archived' : status === 'cancelled' ? 'Cancelled' : 'Active';
  }
}

export const projectLifecycleRules = new ProjectLifecycleRules();
