/**
 * Hands a generated export (CSV or printable HTML) to the share sheet from a private temporary folder, and makes sure
 * the folder is removed: shared, dismissed, canceled before sharing, or failed. Pure orchestration: the file system,
 * share sheet and clock are passed in, so the cancel and cleanup order is tested without a device.
 *
 * canShare is asked before every step that could leak data (creating the folder, writing the file, opening the share
 * sheet). Once it says no, nothing more is written and the share sheet never opens.
 *
 * When the folder is removed:
 * - Canceled, failed, or no share sheet: straight away.
 * - Shared on iOS: straight away. The share sheet resolves from UIActivityViewController's completion handler, which
 *   runs after the chosen activity (a share extension, AirDrop, Save to Files) has finished with the items.
 * - Shared on Android (deferCleanup): later. shareAsync resolves when the chooser returns, but the receiving app may
 *   still be reading the file through its content URI (an upload or attachment that continues in the background). The
 *   folder is recorded and removed on the next export or the next time the app comes to the foreground, once
 *   DEFERRED_SHARE_GRACE_MS has passed since the share sheet closed.
 * - Anything missed (the app was closed before that): the sweep at startup and on every foreground removes any
 *   export-* folder in the cache folder older than STALE_EXPORT_MS, so every folder is eventually removed.
 */
export type TemporaryShareFiles = {
  makeDirectory: (uri: string) => Promise<void>;
  write: (uri: string, contents: string) => Promise<void>;
  remove: (uri: string) => Promise<void>;
  /** Entry names (not URIs) directly inside a folder. */
  list: (uri: string) => Promise<string[]>;
  sharingAvailable: () => Promise<boolean>;
  share: (uri: string, options: { mimeType: string; dialogTitle: string; UTI: string }) => Promise<void>;
};

export type TemporaryShareRequest = {
  cacheDirectory: string | null;
  directoryId: string;
  fileName: string;
  contents: string;
  mimeType: string;
  UTI: string;
  dialogTitle: string;
  canShare: () => boolean;
  /** true on Android: keep the folder after a successful share and let TemporaryShareCleanup remove it later. */
  deferCleanup?: boolean;
};

export type TemporaryShareOutcome = 'shared' | 'canceled';

export const TEMPORARY_SHARE_ERRORS = {
  noStorage: 'Temporary export storage is unavailable on this device.',
  noSharing: 'Sharing is unavailable on this device.',
} as const;

/** How long a shared folder is kept on Android before the next export or foreground may remove it. */
export const DEFERRED_SHARE_GRACE_MS = 2 * 60 * 1000;
/** Export folders older than this are removed by the startup and foreground sweep, recorded or not. */
export const STALE_EXPORT_MS = 10 * 60 * 1000;
/** A folder dated further than this in the future (the clock was moved back) is treated as stale. */
const CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

const EXPORT_FOLDER = /^export-(?:(\d{13})-)?[A-Za-z0-9_-]+\/?$/;

const withSlash = (uri: string): string => (uri.endsWith('/') ? uri : `${uri}/`);

/** export-<created at, ms>-<id>/ inside the cache folder; the creation time in the name lets the sweep date it. */
export function temporaryShareDirectory(cacheDirectory: string, directoryId: string, createdAt: number): string {
  const stamp = String(Math.max(0, Math.floor(createdAt))).padStart(13, '0').slice(-13);
  return `${withSlash(cacheDirectory)}export-${stamp}-${directoryId.replace(/[^a-zA-Z0-9_-]/g, '_')}/`;
}

/**
 * Removes export folders after an Android share (see the file comment). One instance per app; the clock is injected.
 * Every method logs and swallows file-system errors: cleanup never breaks an export or app startup.
 */
export class TemporaryShareCleanup {
  private readonly pending = new Map<string, number>();
  private readonly now: () => number;

  public constructor(private readonly files: Pick<TemporaryShareFiles, 'remove' | 'list'>, now: () => number = () => Date.now()) {
    this.now = now;
  }

  /** Folders kept after a share and not yet removed (for tests and diagnostics). */
  public pendingDirectories(): string[] {
    return [...this.pending.keys()];
  }

  public defer(directory: string): void {
    this.pending.set(directory, this.now());
  }

  /** Removes recorded folders whose grace period has passed. Runs on the next export and on foreground. */
  public async cleanDeferred(): Promise<void> {
    const now = this.now();
    for (const [directory, sharedAt] of [...this.pending]) {
      if (now - sharedAt < DEFERRED_SHARE_GRACE_MS) continue;
      try {
        await this.files.remove(directory);
        this.pending.delete(directory);
      } catch (failure: unknown) {
        console.error('[TemporaryShareCleanup.cleanDeferred] Error:', failure);
      }
    }
  }

  /**
   * Removes every export-* folder in the cache folder older than STALE_EXPORT_MS (by the time in its name). Folders in
   * the older export-<id>/ form (no time) come from builds that removed them straight away, so any left over is stale.
   * A folder recorded here whose grace period has not passed is kept.
   */
  public async sweep(cacheDirectory: string | null): Promise<void> {
    if (!cacheDirectory) return;
    const base = withSlash(cacheDirectory);
    let entries: string[];
    try {
      entries = await this.files.list(base);
    } catch (failure: unknown) {
      console.error('[TemporaryShareCleanup.sweep] Error:', failure);
      return;
    }
    const now = this.now();
    for (const entry of entries) {
      const match = EXPORT_FOLDER.exec(entry);
      if (!match) continue;
      const directory = `${base}${withSlash(entry)}`;
      const sharedAt = this.pending.get(directory);
      if (sharedAt !== undefined && now - sharedAt < DEFERRED_SHARE_GRACE_MS) continue;
      const createdAt = match[1] ? Number(match[1]) : null;
      const age = createdAt === null ? Number.POSITIVE_INFINITY : now - createdAt;
      if (age < STALE_EXPORT_MS && age > -CLOCK_SKEW_MS) continue;
      try {
        await this.files.remove(directory);
        this.pending.delete(directory);
      } catch (failure: unknown) {
        console.error('[TemporaryShareCleanup.sweep] Error:', failure);
      }
    }
  }

  /** App start and every return to the foreground: recorded folders past their grace period, then the sweep. */
  public async onForeground(cacheDirectory: string | null): Promise<void> {
    await this.cleanDeferred();
    await this.sweep(cacheDirectory);
  }
}

export async function shareTemporaryFile(files: TemporaryShareFiles, request: TemporaryShareRequest, cleanup?: TemporaryShareCleanup, now: () => number = () => Date.now()): Promise<TemporaryShareOutcome> {
  if (!request.canShare()) return 'canceled';
  if (!request.cacheDirectory) throw new Error(TEMPORARY_SHARE_ERRORS.noStorage);
  // The next export is one of the points where folders kept after an earlier Android share are removed.
  if (cleanup) await cleanup.cleanDeferred();
  const directory = temporaryShareDirectory(request.cacheDirectory, request.directoryId, now());
  const fileUri = `${directory}${request.fileName.replace(/[\\/]/g, '_')}`;
  let keep = false;
  try {
    await files.makeDirectory(directory);
    if (!request.canShare()) return 'canceled';
    await files.write(fileUri, request.contents);
    if (!request.canShare()) return 'canceled';
    const available = await files.sharingAvailable();
    if (!request.canShare()) return 'canceled';
    if (!available) throw new Error(TEMPORARY_SHARE_ERRORS.noSharing);
    await files.share(fileUri, { mimeType: request.mimeType, dialogTitle: request.dialogTitle, UTI: request.UTI });
    // Only a completed Android share keeps the folder, and only when someone will remove it later.
    keep = request.deferCleanup === true && cleanup !== undefined;
    if (keep) cleanup?.defer(directory);
    return 'shared';
  } finally {
    if (!keep) {
      try {
        await files.remove(directory);
      } catch (failure: unknown) {
        console.error('[shareTemporaryFile] Error:', failure);
      }
    }
  }
}
