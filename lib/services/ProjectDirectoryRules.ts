import type { ProjectRecord, ProjectRole, ProjectStatus } from '@/lib/types/project';

export type ProjectStatusFilter = 'open' | 'completed' | 'archived' | 'cancelled' | 'all';
export type ProjectRoleFilter = ProjectRole | 'all';
type SortKey = 'activity' | 'name' | 'progress' | 'created';
export type ProjectSort = `${SortKey}-${'asc' | 'desc'}`;
export type ProjectDirectoryFilters = { search: string; status: ProjectStatusFilter; role: ProjectRoleFilter; sort: ProjectSort };

/** "Open" is draft, active and paused work; archived projects stay out of the default list. */
export const PROJECT_STATUS_FILTERS: readonly { value: ProjectStatusFilter; label: string; statuses: readonly ProjectStatus[] | null }[] = [
  { value: 'open', label: 'Open', statuses: ['draft', 'active', 'paused'] },
  { value: 'completed', label: 'Completed', statuses: ['completed'] },
  { value: 'archived', label: 'Archived', statuses: ['archived'] },
  { value: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
  { value: 'all', label: 'All', statuses: null },
];
export const PROJECT_ROLE_FILTERS: { value: ProjectRoleFilter; label: string }[] = [
  { value: 'all', label: 'Any role' }, { value: 'owner', label: 'I own' }, { value: 'admin', label: 'Admin' }, { value: 'manager', label: 'Project manager' },
  { value: 'member', label: 'Member' }, { value: 'contributor', label: 'Contributor' }, { value: 'viewer', label: 'Viewer' },
];
export const PROJECT_SORTS: { value: ProjectSort; label: string }[] = [
  { value: 'activity-desc', label: 'Recent activity' }, { value: 'activity-asc', label: 'Oldest activity' },
  { value: 'created-desc', label: 'Newest' }, { value: 'created-asc', label: 'Oldest' },
  { value: 'name-asc', label: 'Name A–Z' }, { value: 'name-desc', label: 'Name Z–A' },
  { value: 'progress-desc', label: 'Most progress' }, { value: 'progress-asc', label: 'Least progress' },
];
export const DEFAULT_PROJECT_FILTERS: ProjectDirectoryFilters = { search: '', status: 'open', role: 'all', sort: 'activity-desc' };

/** Records read back from the phone can hold dates as text. */
const toTime = (value: Date | string | undefined): number => (value ? new Date(value).getTime() || 0 : 0);

/** Which projects the Projects tab lists, and in what order. Pure. */
export class ProjectDirectoryRules {
  public matchesStatus(project: Pick<ProjectRecord, 'status'>, filter: ProjectStatusFilter): boolean {
    const statuses = PROJECT_STATUS_FILTERS.find((entry) => entry.value === filter)?.statuses;
    return !statuses || statuses.includes(project.status);
  }

  /** `focusedId` (the project a notice was about) comes first. */
  public list(projects: readonly ProjectRecord[], filters: ProjectDirectoryFilters, focusedId = ''): ProjectRecord[] {
    const term = filters.search.trim().toLowerCase();
    const [key, direction] = filters.sort.split('-') as [SortKey, 'asc' | 'desc'];
    const compare = (first: ProjectRecord, second: ProjectRecord): number => {
      if (key === 'name') return first.name.localeCompare(second.name);
      if (key === 'progress') return first.progress - second.progress;
      return key === 'created' ? toTime(first.createdAt) - toTime(second.createdAt) : toTime(first.updatedAt) - toTime(second.updatedAt);
    };
    return projects
      .filter((project) => this.matchesStatus(project, filters.status) && (filters.role === 'all' || project.role === filters.role)
        && (!term || `${project.name} ${project.description} ${project.tags.join(' ')}`.toLowerCase().includes(term)))
      .sort((first, second) => Number(second.id === focusedId) - Number(first.id === focusedId) || (direction === 'asc' ? compare(first, second) : -compare(first, second)));
  }

  /** Overdue tasks over the projects that were checked. Partial when an open project was not, or not all its tasks. */
  public overdue(projects: readonly Pick<ProjectRecord, 'id' | 'status'>[], pulses: ReadonlyMap<string, { overdueTasks: number; taskScanCapped: boolean }>): { count: number; isPartial: boolean } {
    const open = projects.filter((project) => this.matchesStatus(project, 'open'));
    const checked = open.flatMap((project) => pulses.get(project.id) ?? []);
    return { count: checked.reduce((total, pulse) => total + pulse.overdueTasks, 0), isPartial: checked.length < open.length || checked.some((pulse) => pulse.taskScanCapped) };
  }

  public isFiltered(filters: ProjectDirectoryFilters): boolean {
    return Boolean(filters.search.trim()) || filters.status !== DEFAULT_PROJECT_FILTERS.status || filters.role !== DEFAULT_PROJECT_FILTERS.role;
  }
}

export const projectDirectoryRules = new ProjectDirectoryRules();
