import type { WorkflowStatus } from '@/lib/types/project';
import { DEFAULT_WORKFLOW, WORKFLOW_COLORS, WORKFLOW_LIMIT, type WorkStatus } from '@/lib/types/projectWork';

export const STATUS_NAME_LIMIT = 40;
/** What a status means for the project, whatever it is called. */
export const STATUS_KINDS: readonly { value: WorkStatus; label: string; detail: string }[] = [
  { value: 'todo', label: 'Not started', detail: 'Nobody is on it yet' },
  { value: 'in-progress', label: 'In progress', detail: 'Someone is working on it' },
  { value: 'blocked', label: 'Blocked', detail: 'Something is in the way' },
  { value: 'done', label: 'Done', detail: 'Counts as finished' },
  { value: 'cancelled', label: 'Cancelled', detail: 'Will not be done' },
];

export type StatusMoves = { [removedId: string]: string };
export type WorkflowDraft = { workflow: WorkflowStatus[]; moves: StatusMoves };

/** Editing a project's own statuses, with the server's rules (ProjectWorkflowService). Pure. */
export class ProjectWorkflowEditRules {
  public start(workflow: readonly WorkflowStatus[]): WorkflowDraft { return { workflow: [...workflow], moves: {} }; }

  public newStatus(workflow: readonly WorkflowStatus[], id: string): WorkflowStatus {
    return { id, name: '', category: 'in-progress', color: WORKFLOW_COLORS.find((color) => !workflow.some((status) => status.color === color)) ?? WORKFLOW_COLORS[0] };
  }

  /** Replaces the status, or puts a new one after the last of its kind. */
  public save(draft: WorkflowDraft, status: WorkflowStatus): WorkflowDraft {
    const clean = { ...status, name: status.name.trim() };
    if (draft.workflow.some((entry) => entry.id === clean.id)) return { ...draft, workflow: draft.workflow.map((entry) => (entry.id === clean.id ? clean : entry)) };
    const last = draft.workflow.map((entry) => entry.category).lastIndexOf(clean.category);
    const at = last < 0 ? draft.workflow.length : last + 1;
    return { ...draft, workflow: [...draft.workflow.slice(0, at), clean, ...draft.workflow.slice(at)] };
  }

  public shift(draft: WorkflowDraft, id: string, by: -1 | 1): WorkflowDraft {
    const from = draft.workflow.findIndex((status) => status.id === id);
    const to = from + by;
    if (from < 0 || to < 0 || to >= draft.workflow.length) return draft;
    const workflow = [...draft.workflow];
    [workflow[from], workflow[to]] = [workflow[to], workflow[from]];
    return { ...draft, workflow };
  }

  /** Takes a status away; its tasks, and those already on their way to it, go to `targetId`. */
  public remove(draft: WorkflowDraft, id: string, targetId: string, saved: readonly WorkflowStatus[]): WorkflowDraft {
    const moves: StatusMoves = Object.fromEntries(Object.entries(draft.moves).map(([from, to]) => [from, to === id ? targetId : to]));
    if (saved.some((status) => status.id === id)) moves[id] = targetId;
    return { workflow: draft.workflow.filter((status) => status.id !== id), moves };
  }

  /** Why the status cannot be saved like this; '' when it can. */
  public problem(workflow: readonly WorkflowStatus[], status: WorkflowStatus): string {
    const name = status.name.trim().toLowerCase();
    if (!name) return 'Give the status a name.';
    if (name.length > STATUS_NAME_LIMIT) return `Use up to ${STATUS_NAME_LIMIT} characters.`;
    return workflow.some((entry) => entry.id !== status.id && entry.name.trim().toLowerCase() === name) ? 'Another status has this name.' : '';
  }

  /** The five standard statuses keep their kind, and every kind keeps at least one status. */
  public canChangeKind(workflow: readonly WorkflowStatus[], status: WorkflowStatus): boolean {
    return !DEFAULT_WORKFLOW.some((entry) => entry.id === status.id) && !this.isLastOfKind(workflow, status.id);
  }

  public canRemove(workflow: readonly WorkflowStatus[], id: string): boolean {
    return workflow.some((status) => status.id === id) && !this.isLastOfKind(workflow, id);
  }

  public canAdd(workflow: readonly WorkflowStatus[]): boolean { return workflow.length < WORKFLOW_LIMIT; }

  public hasChanged(draft: WorkflowDraft, saved: readonly WorkflowStatus[]): boolean {
    return draft.workflow.length !== saved.length || draft.workflow.some((status, index) => {
      const before = saved[index];
      return status.id !== before.id || status.name !== before.name || status.color !== before.color || status.category !== before.category;
    });
  }

  private isLastOfKind(workflow: readonly WorkflowStatus[], id: string): boolean {
    const kind = workflow.find((status) => status.id === id)?.category;
    return kind !== undefined && workflow.filter((status) => status.category === kind).length === 1;
  }
}

export const projectWorkflowEditRules = new ProjectWorkflowEditRules();
