import { toast } from 'sonner-native';

/** Matches the toast host's TOAST_VISIBLE_MS, plus time for the exit animation. */
const SCREEN_TOAST_LIFETIME_MS = 3400;

/**
 * Toasts that belong to the screen they came from (e.g. "Repost removed"): each has a stable id, so repeated taps
 * replace one toast instead of stacking, and they're dismissed when the user moves to another screen.
 */
export class ScreenToastService {
  private static instance: ScreenToastService;
  private readonly activeIds = new Set<string>();
  private readonly dismissTimers = new Map<string, ReturnType<typeof setTimeout>>();

  private constructor() {}

  public static getInstance(): ScreenToastService {
    if (!ScreenToastService.instance) ScreenToastService.instance = new ScreenToastService();
    return ScreenToastService.instance;
  }

  public success(id: string, message: string): void {
    this.activeIds.add(id);
    toast.success(message, { id, onDismiss: () => this.forget(id), onAutoClose: () => this.forget(id) });
    // Replacing a toast that is already showing (repost, then undo) can leave sonner without a running timer on iOS,
    // so the toast stayed up for good. Close it ourselves once its time is up.
    const previousTimer = this.dismissTimers.get(id);
    if (previousTimer) clearTimeout(previousTimer);
    this.dismissTimers.set(id, setTimeout(() => {
      toast.dismiss(id);
      this.forget(id);
    }, SCREEN_TOAST_LIFETIME_MS));
  }

  /** Takes one toast away early, e.g. when the change it announced failed. */
  public dismiss(id: string): void {
    toast.dismiss(id);
    this.forget(id);
  }

  /** Called by the toast host when the route changes. */
  public dismissAll(): void {
    this.activeIds.forEach((id) => toast.dismiss(id));
    this.activeIds.clear();
    this.dismissTimers.forEach((timer) => clearTimeout(timer));
    this.dismissTimers.clear();
  }

  private forget(id: string): void {
    this.activeIds.delete(id);
    const timer = this.dismissTimers.get(id);
    if (timer) clearTimeout(timer);
    this.dismissTimers.delete(id);
  }
}

export const screenToastService = ScreenToastService.getInstance();
