import AsyncStorage from '@react-native-async-storage/async-storage';
import { TASK_GROUPINGS, type TaskGroup, type TaskGroupBy } from './ProjectTaskGroupRules';
import { TASK_SORTS, type TaskSortBy } from './ProjectTaskOrderRules';
import { EMPTY_TASK_FILTER, projectTaskFilterRules, type ProjectTaskFilter } from './ProjectTaskFilterRules';

export type ProjectViewId =
  | 'list' | 'board' | 'calendar' | 'timeline' | 'workload' | 'dashboard'
  | 'overview' | 'milestones' | 'people' | 'files' | 'deliverables' | 'registers' | 'clients' | 'time' | 'report';
export const WORK_VIEWS: readonly { id: ProjectViewId; label: string }[] = [
  { id: 'list', label: 'List' }, { id: 'board', label: 'Board' }, { id: 'dashboard', label: 'Dashboard' }, { id: 'calendar', label: 'Calendar' }, { id: 'timeline', label: 'Timeline' }, { id: 'workload', label: 'Workload' },
];
const RECORD_VIEW_IDS: readonly ProjectViewId[] = ['overview', 'milestones', 'people', 'files', 'deliverables', 'registers', 'clients', 'time', 'report'];
/** Names used by older links and the website. */
const VIEW_ALIASES: { [name: string]: ProjectViewId } = { tasks: 'list', kanban: 'board', team: 'people', members: 'people', timesheets: 'time', stakeholders: 'clients', risks: 'registers' };

export type ProjectViewPreferences = {
  view: ProjectViewId;
  groupBy: TaskGroupBy;
  /** How the list orders the tasks of a group. */
  sortBy: TaskSortBy;
  /** The search text is never kept. */
  filter: ProjectTaskFilter;
  /** Groups folded or opened by hand, by `foldKey`. */
  folded: { [foldKey: string]: boolean };
};
export const DEFAULT_VIEW_PREFERENCES: ProjectViewPreferences = { view: 'list', groupBy: 'status', sortBy: 'default', filter: EMPTY_TASK_FILTER, folded: {} };

const PREFIX = 'project-view:';
const MAXIMUM_FOLDED = 100;
type Store = Pick<typeof AsyncStorage, 'getItem' | 'setItem'>;

/** How someone last looked at a project (view, grouping, filters, folded groups), kept on this phone for each account and project. */
export class ProjectViewPreferenceService {
  public constructor(private readonly store: Store = AsyncStorage) {}

  /** The view a link asks for; null when it names none. */
  public viewFrom(...names: (string | string[] | undefined)[]): ProjectViewId | null {
    for (const name of names) {
      if (typeof name !== 'string') continue;
      const view = this.readView(name) ?? VIEW_ALIASES[name];
      if (view) return view;
    }
    return null;
  }

  public foldKey(groupBy: TaskGroupBy, group: Pick<TaskGroup, 'key'>): string {
    return `${groupBy}:${group.key}`;
  }

  /** Finished work is folded until someone opens it. */
  public isFolded(preferences: ProjectViewPreferences, group: Pick<TaskGroup, 'key' | 'isFinished'>): boolean {
    return preferences.folded[this.foldKey(preferences.groupBy, group)] ?? group.isFinished;
  }

  public async load(userId: string, projectId: string): Promise<ProjectViewPreferences> {
    try {
      const stored: unknown = JSON.parse(await this.store.getItem(this.keyOf(userId, projectId)) ?? 'null');
      return this.read(stored);
    } catch (error: unknown) {
      console.warn('[ProjectViewPreferenceService.load] Error:', error instanceof Error ? error.message : 'choice not readable');
      return DEFAULT_VIEW_PREFERENCES;
    }
  }

  public async save(userId: string, projectId: string, preferences: ProjectViewPreferences): Promise<void> {
    try {
      const folded = Object.fromEntries(Object.entries(preferences.folded).slice(-MAXIMUM_FOLDED));
      await this.store.setItem(this.keyOf(userId, projectId), JSON.stringify({ ...preferences, folded, filter: { ...preferences.filter, search: '' } }));
    } catch (error: unknown) {
      // The choice still holds until the screen closes.
      console.warn('[ProjectViewPreferenceService.save] Error:', error instanceof Error ? error.message : 'choice not saved');
    }
  }

  private read(value: unknown): ProjectViewPreferences {
    if (!value || typeof value !== 'object') return DEFAULT_VIEW_PREFERENCES;
    const stored = value as { [key: string]: unknown };
    const folded = stored.folded && typeof stored.folded === 'object' ? Object.entries(stored.folded).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean') : [];
    return {
      view: this.workView(stored.view) ?? 'list',
      groupBy: TASK_GROUPINGS.find((grouping) => grouping.value === stored.groupBy)?.value ?? 'status',
      sortBy: TASK_SORTS.find((sort) => sort.value === stored.sortBy)?.value ?? 'default',
      filter: projectTaskFilterRules.read(stored.filter),
      folded: Object.fromEntries(folded),
    };
  }

  /** Only a way of working is remembered: a visit to People or Files is not where someone wants to land next time. */
  public workView(value: unknown): ProjectViewId | null {
    return WORK_VIEWS.find((view) => view.id === value)?.id ?? null;
  }

  private readView(value: unknown): ProjectViewId | null {
    return [...WORK_VIEWS.map((view) => view.id), ...RECORD_VIEW_IDS].find((id) => id === value) ?? null;
  }

  private keyOf(userId: string, projectId: string): string {
    return `${PREFIX}${userId}:${projectId}`;
  }
}

export const projectViewPreferenceService = new ProjectViewPreferenceService();
