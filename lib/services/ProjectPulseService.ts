import { projectService } from './ProjectService';
import { projectInsightRules, type ProjectPulse } from './ProjectInsightRules';
import type { ProjectRecord } from '@/lib/types/project';

/** Project cards preview up to 12 open projects, four at a time. */
export const MAX_PULSE_PROJECTS = 12;
const CONCURRENT_PROJECT_LIMIT = 4;
const PULSE_FRESH_MS = 2 * 60 * 1000;

export type ProjectDirectoryPulse = Pick<ProjectPulse, 'overdueTasks' | 'myOpenTasks' | 'nextMilestone'> & {
  taskScanCapped: boolean;
  milestoneScanCapped: boolean;
};

type CachedPulse = { viewerId: string; loadedAt: number; versionKey: string; pulse: ProjectDirectoryPulse };

/**
 * The overdue count and next milestone on each projects-list card. The project document has no such counters, so
 * the tasks and milestones of the viewer's open (active or paused) projects are read once, bounded and cached briefly.
 */
export class ProjectPulseService {
  private static instance: ProjectPulseService;
  private readonly cache = new Map<string, CachedPulse>();
  private readonly inFlight = new Map<string, Promise<ProjectDirectoryPulse | null>>();

  private constructor(private readonly source: Pick<typeof projectService, 'fetchDirectoryInputs'> = projectService) {}

  public static getInstance(): ProjectPulseService {
    if (!ProjectPulseService.instance) ProjectPulseService.instance = new ProjectPulseService();
    return ProjectPulseService.instance;
  }

  /** A separate instance reading through the given project service (tests, where module mocks are shared across files). */
  public static withSource(source: Pick<typeof projectService, 'fetchDirectoryInputs'>): ProjectPulseService {
    return new ProjectPulseService(source);
  }

  /** Projects whose cards get a pulse: accepted membership, still open, most recently active first, capped. */
  public eligible(projects: readonly ProjectRecord[]): ProjectRecord[] {
    return projects
      .filter((project) => project.membershipStatus === 'accepted' && (project.status === 'draft' || project.status === 'active' || project.status === 'paused'))
      .slice(0, MAX_PULSE_PROJECTS);
  }

  public async load(projects: readonly ProjectRecord[], viewerId: string, force = false): Promise<Map<string, ProjectDirectoryPulse>> {
    const targets = this.eligible(projects);
    const today = projectInsightRules.today();
    const pulses = new Map<string, ProjectDirectoryPulse>();
    let next = 0;
    const loadNext = async () => {
      while (next < targets.length) {
        const project = targets[next++];
        const pulse = await this.loadOne(project, viewerId, today, force);
        if (pulse) pulses.set(project.id, pulse);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENT_PROJECT_LIMIT, targets.length) }, () => loadNext()));
    return pulses;
  }

  private loadOne(project: ProjectRecord, viewerId: string, today: string, force: boolean): Promise<ProjectDirectoryPulse | null> {
    const versionKey = JSON.stringify([project.updatedAt, today]);
    const entry = this.cache.get(project.id);
    if (!force && entry && entry.viewerId === viewerId && entry.versionKey === versionKey && Date.now() - entry.loadedAt < PULSE_FRESH_MS) {
      return Promise.resolve(entry.pulse);
    }
    const requestKey = JSON.stringify([viewerId, project.id, versionKey]);
    const existing = this.inFlight.get(requestKey);
    if (existing) return existing;
    const request = (async (): Promise<ProjectDirectoryPulse | null> => {
      try {
        const { tasks, overdueCandidates, milestones, taskScanCapped, milestoneScanCapped } =
          await this.source.fetchDirectoryInputs(project.id, viewerId, today);
        const overdue = new Set([...tasks, ...overdueCandidates].filter((task) => projectInsightRules.isOverdue(task, today)).map((task) => task.id));
        const milestone = projectInsightRules.nextMilestone(milestones);
        const pulse = {
          overdueTasks: overdue.size,
          myOpenTasks: tasks.filter((task) => projectInsightRules.isOpen(task) && projectInsightRules.isAssignedTo(task, viewerId)).length,
          nextMilestone: milestone ? { id: milestone.id, name: milestone.name, dueDate: milestone.dueDate } : null,
          taskScanCapped,
          milestoneScanCapped,
        };
        this.cache.set(project.id, { viewerId, loadedAt: Date.now(), versionKey, pulse });
        return pulse;
      } catch (error: unknown) {
        if (entry && this.cache.get(project.id) === entry) this.cache.delete(project.id);
        console.warn('[ProjectPulseService.loadOne] Error:', error instanceof Error ? error.message : 'Project preview could not load.');
        return null;
      } finally {
        this.inFlight.delete(requestKey);
      }
    })();
    this.inFlight.set(requestKey, request);
    return request;
  }
}

export const projectPulseService = ProjectPulseService.getInstance();
