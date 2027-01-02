import type { AppUpdateSource, AppUpdateStatus } from '@/lib/services/AppUpdateStateMachine';

/** siteConfig/mobileApp.criticalOta, validated: every bundle of this app version made before createdAtMs must update. */
export type CriticalOta = {
  createdAtMs: number;
  /** Why the update can't wait, shown to the person. */
  reason: string;
};

type BlockingInput = {
  status: AppUpdateStatus;
  source: AppUpdateSource | null;
  criticalOta: CriticalOta | null;
  /** When the running bundle was made; null when expo-updates doesn't say. */
  runningCreatedAtMs: number | null;
};

/** The steps of a quick update this phone can finish. A failed download is not one: nobody is locked in with an error. */
const INSTALLABLE_STATUSES: ReadonlySet<AppUpdateStatus> = new Set(['available', 'downloading', 'verifying', 'ready_to_restart']);

/**
 * Updates are optional: people keep using Ourlime and can pick "Later". Only an update marked critical blocks, and only
 * while this phone can install it. Store releases block through minimumVersion (AppVersionService.evaluate); this covers
 * quick updates. The rule and how to mark one: .agents/skills/app-updates/SKILL.md.
 */
export class AppUpdatePolicy {
  private static instance: AppUpdatePolicy;

  private constructor() {}

  public static getInstance(): AppUpdatePolicy {
    if (!AppUpdatePolicy.instance) AppUpdatePolicy.instance = new AppUpdatePolicy();
    return AppUpdatePolicy.instance;
  }

  public isBlocking({ status, source, criticalOta, runningCreatedAtMs }: BlockingInput): boolean {
    return source === 'ota' && INSTALLABLE_STATUSES.has(status) && this.needsCriticalOta(criticalOta, runningCreatedAtMs);
  }

  /** True when the running bundle is older than the critical quick update. */
  public needsCriticalOta(criticalOta: CriticalOta | null, runningCreatedAtMs: number | null): boolean {
    return criticalOta !== null && (runningCreatedAtMs === null || runningCreatedAtMs < criticalOta.createdAtMs);
  }
}

export const appUpdatePolicy = AppUpdatePolicy.getInstance();
