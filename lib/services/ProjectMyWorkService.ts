import { projectWorkErrorMessage, projectWorkService, type ProjectWorkService } from './ProjectWorkService';
import { projectMyWorkRules } from './ProjectMyWorkRules';
import { withCleanup } from '@/lib/utils/withCleanup';
import type { MyWork } from '@/lib/types/projectWork';

export type MyWorkState = {
  userId: string;
  /** What to show: the server's answer with this person's unsaved changes on top. null before anything was read. */
  work: MyWork | null;
  isLoading: boolean;
  /** Why the last read failed; the saved list stays on screen. */
  error: string;
};
type Change = (work: MyWork) => MyWork;

const CACHE_NAMESPACE = 'project-my-work';
const CACHE_KEY = 'mine';
const CACHE_MS = 7 * 24 * 60 * 60 * 1000;
const IDLE: MyWorkState = { userId: '', work: null, isLoading: false, error: '' };

/** The saved copy on this phone. Loaded only when used, so the rules above can be tested without the database. */
const diskCache = {
  read: async (userId: string): Promise<MyWork | null> => {
    const { localCacheService } = await import('./LocalCacheService');
    return projectMyWorkRules.readSaved((await localCacheService.read<Partial<MyWork>>(userId, CACHE_NAMESPACE, CACHE_KEY))?.data);
  },
  write: async (userId: string, work: MyWork): Promise<void> => {
    const { localCacheService } = await import('./LocalCacheService');
    await localCacheService.write(userId, CACHE_NAMESPACE, CACHE_KEY, work, { expiresAt: Date.now() + CACHE_MS });
  },
};

/**
 * One person's tasks and reminders across projects. Opens from the phone's saved copy, then asks the server. A change
 * shows at once and is taken back when saving fails; an answer that was already on its way when a change was saved is
 * asked for again, so a finished task never jumps back.
 */
export class ProjectMyWorkService {
  private state: MyWorkState = IDLE;
  private saved: MyWork | null = null;
  private pending: Change[] = [];
  private readonly listeners = new Set<() => void>();
  private reading: Promise<void> | null = null;
  private epoch = 0;

  public constructor(private readonly source: Pick<ProjectWorkService, 'myWork'> = projectWorkService, private readonly cache: typeof diskCache = diskCache) {}

  public readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  public readonly getState = (): MyWorkState => this.state;

  /** Shows this person's saved list and refreshes it. Another account starts empty. */
  public async open(userId: string): Promise<void> {
    if (this.state.userId !== userId) {
      this.saved = null; this.pending = []; this.reading = null; this.epoch += 1;
      this.set({ ...IDLE, userId, isLoading: Boolean(userId) });
      if (!userId) return;
      const cached = await this.cache.read(userId).catch(() => null);
      if (this.state.userId !== userId) return;
      if (cached && !this.saved) { this.saved = cached; this.show(); }
    }
    await this.refresh();
  }

  public async refresh(): Promise<void> {
    if (!this.state.userId) return;
    if (this.reading) return await this.reading;
    const userId = this.state.userId;
    const reading = withCleanup(this.read(userId), () => { if (this.reading === reading) this.reading = null; });
    this.reading = reading;
    await reading;
  }

  /** Shows a change, saves it, and keeps it or takes it back. Rejects when saving failed. */
  public async change<TResult>(apply: Change, save: () => Promise<TResult>): Promise<TResult> {
    const userId = this.state.userId;
    this.pending = [...this.pending, apply];
    this.show();
    try {
      const result = await save();
      if (this.state.userId === userId) this.keep(apply);
      return result;
    } catch (error: unknown) {
      if (this.state.userId === userId) { this.pending = this.pending.filter((entry) => entry !== apply); this.show(); }
      throw error;
    }
  }

  /** A change that is already saved, such as a reminder from its own sheet. */
  public keep(apply: Change): void {
    this.epoch += 1;
    this.pending = this.pending.filter((entry) => entry !== apply);
    if (this.saved) { this.saved = apply(this.saved); this.store(); }
    this.show();
  }

  private async read(userId: string): Promise<void> {
    this.set({ ...this.state, isLoading: true });
    try {
      let epoch = this.epoch;
      let work = await this.source.myWork();
      for (let attempt = 0; attempt < 2 && epoch !== this.epoch && this.state.userId === userId; attempt += 1) {
        epoch = this.epoch;
        work = await this.source.myWork();
      }
      if (this.state.userId !== userId) return;
      this.saved = work;
      this.set({ ...this.state, isLoading: false, error: '' });
      this.show();
      this.store();
    } catch (error: unknown) {
      if (this.state.userId === userId) this.set({ ...this.state, isLoading: false, error: projectWorkErrorMessage(error, 'Your tasks could not be loaded.') });
    }
  }

  private store(): void {
    const { userId } = this.state;
    if (this.saved && userId) void this.cache.write(userId, this.saved).catch((error: unknown) => console.warn('[ProjectMyWorkService.store] Error:', error instanceof Error ? error.message : error));
  }

  private show(): void {
    this.set({ ...this.state, work: this.saved ? this.pending.reduce((work, apply) => apply(work), this.saved) : null });
  }

  private set(state: MyWorkState): void {
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }
}

export const projectMyWorkService = new ProjectMyWorkService();
