import type { ProjectTaskActions } from '@/lib/hooks/useProjectTaskActions';
import type { TaskGroupSource, TaskPlace } from '@/lib/services/ProjectTaskGroupRules';
import type { Milestone, ProjectRecord, Task, TeamMember } from '@/lib/types/project';

export type TaskPickerKind = 'status' | 'people' | 'startDate' | 'dueDate' | 'priority' | 'milestone';

/** What every task view of the project screen needs. */
export type ProjectViewContext = {
  project: ProjectRecord;
  /** Everything not archived, before any filter. */
  tasks: Task[];
  milestones: Milestone[];
  memberById: ReadonlyMap<string, TeamMember>;
  milestoneNameOf: (milestoneId: string | undefined) => string;
  /** How many unfinished tasks this one waits on. */
  blockedByCountOf: (task: Task) => number;
  /** Workflow, accepted members, today and what the viewer may do. */
  source: TaskGroupSource;
  canWrite: boolean;
  canEditTask: (task: Task) => boolean;
  activeTimerTaskId: string | null;
  actions: ProjectTaskActions;
  onOpenTask: (task: Task) => void;
  /** Tells which tasks the open view shows, top to bottom, so a task can lead to the next one. */
  onShowTasks: (taskIds: readonly string[]) => void;
  /** The full New task sheet. */
  onCreateTask: () => void;
  /** Opens the picker for one task, or for several at once. */
  onPick: (tasks: Task[], kind: TaskPickerKind) => void;
  onToggleDone: (task: Task) => void;
  /** Saves a title typed in a quick add row; false keeps the text. */
  onQuickAdd: (title: string, place: TaskPlace) => Promise<boolean>;
  /** Who a quick task goes to, in words ("Assigned to me"). */
  assigneeHint: (place: TaskPlace) => string;
};
