import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { doc, getDoc, onSnapshot, type Unsubscribe } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import type { CriticalOta } from './AppUpdatePolicy';

/**
 * siteConfig/mobileApp (public read, admin write in firestore.rules). Every field is optional; a missing doc or
 * field means "no minimum" and "no update".
 */
export type MobileAppConfig = {
  minimumVersion?: unknown;
  androidStoreUrl?: unknown;
  iosStoreUrl?: unknown;
  updateMessage?: unknown;
  latestVersion?: unknown;
  latestVersionCode?: unknown;
  apkUrl?: unknown;
  apkSha256?: unknown;
  apkSizeBytes?: unknown;
  releaseNotes?: unknown;
  releasedAt?: unknown;
  otaAvailable?: unknown;
  sideloadUpdates?: unknown;
  /** The announced quick update (scripts/publish-ota.cjs): { runtimeVersion, notes, … }. */
  latestOta?: unknown;
  /** The last quick update that can't wait: { runtimeVersion, createdAtMs, reason } (scripts/publish-ota.cjs --critical). */
  criticalOta?: unknown;
};

/** The newest published build, validated. Fields that failed validation are null (never trusted half-way). */
export type AppRelease = {
  version: string;
  versionCode: number | null;
  apkUrl: string | null;
  apkSha256: string | null;
  apkSizeBytes: number | null;
  releaseNotes: string[];
  releasedAtMs: number | null;
  otaAvailable: boolean;
  /** Kill switch: false turns the in-app APK installer off (the store link is used instead). */
  sideloadUpdates: boolean;
};

/** What this device is running. versionCode is null when the native build number can't be read. */
export type InstalledBuild = {
  version: string;
  versionCode: number | null;
};

export type AppVersionCheck =
  | { status: 'supported' }
  | {
    status: 'update_available';
    installedVersion: string;
    installedVersionCode: number | null;
    storeUrl: string;
    release: AppRelease;
  }
  | {
    status: 'update_required';
    installedVersion: string;
    minimumVersion: string;
    storeUrl: string;
    message: string;
    release: AppRelease | null;
  };

// The app keeps running while this loads (the screen appears when the answer arrives), so the wait can be long.
const CONFIG_TIMEOUT_MS = 30000;
export const ANDROID_STORE_URL = 'https://play.google.com/store/apps/details?id=com.ourlime.mobile';
export const IOS_STORE_URL = 'https://apps.apple.com/app/id6842477470';
/** Opens the App Store app itself; the https link can end up in a browser. */
export const IOS_STORE_APP_URL = 'itms-apps://apps.apple.com/app/id6842477470';
/** Apple's public listing. It names a version only once that version is approved and released. */
const APP_STORE_LOOKUP_URL = 'https://itunes.apple.com/lookup?id=6842477470';
const APP_STORE_LOOKUP_TIMEOUT_MS = 10000;
const DEFAULT_CRITICAL_REASON = 'This update fixes something important, so Ourlime needs it before you carry on.';
const STORE_URL_PATTERN = /^(https:\/\/|market:\/\/|itms-apps:\/\/)/;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const DEFAULT_MESSAGE = 'This version of Ourlime is no longer supported. Update to the latest version to keep using the app.';
const MAX_RELEASE_NOTES = 12;
const MAX_RELEASE_NOTE_LENGTH = 240;

const readString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

const readPositiveInteger = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;

const readHttpsUrl = (value: unknown): string | null => {
  const text = readString(value);
  if (!text.startsWith('https://')) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && Boolean(url.hostname) ? text : null;
  } catch {
    return null;
  }
};

const readTimestampMs = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  const timestamp = value as { toMillis?: () => number } | null | undefined;
  if (typeof timestamp?.toMillis === 'function') {
    const millis = timestamp.toMillis();
    return Number.isFinite(millis) ? millis : null;
  }
  return null;
};

/**
 * Minimum supported app version and the newest published release. Newer releases are offered, never forced. Only builds
 * older than siteConfig/mobileApp.minimumVersion are blocked with an update screen; raise it for critical updates only
 * (.agents/skills/app-updates/SKILL.md). A minimum the store doesn't have yet never blocks, and iPhones are offered
 * only what the App Store really has (Apple's review lags behind Play).
 * Fails open: if the config can't be read in time or is malformed, the app runs and nothing is offered.
 */
export class AppVersionService {
  private static instance: AppVersionService;
  /** The version on the App Store now (iOS only); null until Apple's listing has answered. */
  private appStoreVersion: string | null = null;

  private constructor() {}

  public static getInstance(): AppVersionService {
    if (!AppVersionService.instance) AppVersionService.instance = new AppVersionService();
    return AppVersionService.instance;
  }

  public getInstalledVersion(): string {
    return readString(Constants.expoConfig?.version);
  }

  /** versionName from the app config, versionCode from the native build (never parsed from app.json at runtime). */
  public getInstalledBuild(): InstalledBuild {
    let versionCode: number | null = null;
    try {
      // Lazy: dev clients built before expo-application was added don't have the native module.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Application = require('expo-application') as typeof import('expo-application');
      const parsed = Number(Application.nativeBuildVersion);
      versionCode = Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
    } catch (error) {
      console.warn('[AppVersionService.getInstalledBuild] Error:', error instanceof Error ? error.message : 'Unknown error');
    }
    return { version: this.getInstalledVersion(), versionCode };
  }

  public async check(): Promise<AppVersionCheck> {
    try {
      const [config] = await Promise.all([this.loadConfig(), this.refreshAppStoreVersion()]);
      const installed = this.getInstalledBuild();
      return this.evaluate(installed.version, config, Platform.OS, installed.versionCode, this.appStoreVersion);
    } catch (error) {
      console.warn('[AppVersionService.check] Error:', error instanceof Error ? error.message : 'Unknown error');
      return { status: 'supported' };
    }
  }

  public getAppStoreVersion(): string | null {
    return this.appStoreVersion;
  }

  /** Asks Apple which version is on the App Store. A failed lookup keeps the last answer. */
  private async refreshAppStoreVersion(): Promise<void> {
    if (Platform.OS !== 'ios') return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), APP_STORE_LOOKUP_TIMEOUT_MS);
    try {
      // The time part changes every 10 minutes, so a cached answer doesn't hide a new version for long.
      const response = await fetch(`${APP_STORE_LOOKUP_URL}&t=${Math.floor(Date.now() / 600000)}`, { signal: controller.signal });
      const version = this.readAppStoreVersion(await response.json());
      if (version) this.appStoreVersion = version;
    } catch (error) {
      console.warn('[AppVersionService.refreshAppStoreVersion] Error:', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      clearTimeout(timer);
    }
  }

  public readAppStoreVersion(listing: unknown): string | null {
    const results = (listing as { results?: unknown } | null)?.results;
    if (!Array.isArray(results)) return null;
    const version = readString((results[0] as { version?: unknown } | undefined)?.version);
    return this.parseVersion(version) ? version : null;
  }

  /**
   * Follows siteConfig/mobileApp live (public read, works before sign-in), so a release shows up within seconds.
   * Errors are reported as null (= nothing to offer); the foreground re-check is the safety net.
   */
  public subscribe(onConfig: (config: MobileAppConfig | null) => void): Unsubscribe {
    try {
      return onSnapshot(
        doc(db, 'siteConfig', 'mobileApp'),
        (snapshot) => onConfig(snapshot.exists() ? (snapshot.data() as MobileAppConfig) : null),
        (error) => console.warn('[AppVersionService.subscribe] Error:', error.message),
      );
    } catch (error) {
      console.warn('[AppVersionService.subscribe] Error:', error instanceof Error ? error.message : 'Unknown error');
      return () => undefined;
    }
  }

  /** Pure decision, so it can be tested without Firestore. */
  public evaluate(
    installedVersion: string,
    config: MobileAppConfig | null,
    platform: string,
    installedVersionCode: number | null = null,
    appStoreVersion: string | null = null,
  ): AppVersionCheck {
    if (!config) return { status: 'supported' };
    const installed = this.parseVersion(installedVersion);
    const release = platform === 'ios' ? this.readAppStoreRelease(config, appStoreVersion) : this.readRelease(config);
    const minimumVersion = readString(config.minimumVersion);
    const minimum = this.parseVersion(minimumVersion);
    // Nobody is blocked for a version the store doesn't have: they would be locked out with nothing to install.
    const newest = this.parseVersion(release?.version ?? '');
    // On iPhone an unanswered App Store listing counts as "not there"; the next check asks again.
    const isMinimumPublished = Boolean(minimum && (newest ? this.compare(minimum, newest) <= 0 : platform !== 'ios'));
    if (installed && minimum && isMinimumPublished && this.compare(installed, minimum) < 0) {
      return {
        status: 'update_required',
        installedVersion,
        minimumVersion,
        storeUrl: this.storeUrl(config, platform),
        message: readString(config.updateMessage) || DEFAULT_MESSAGE,
        release: release && this.isNewer(release, installed, installedVersionCode, platform) ? release : null,
      };
    }
    if (release && this.isNewer(release, installed, installedVersionCode, platform)) {
      return { status: 'update_available', installedVersion, installedVersionCode, storeUrl: this.storeUrl(config, platform), release };
    }
    return { status: 'supported' };
  }

  /** The announced quick update's notes when it targets this app version (its runtime); empty otherwise. */
  public readOtaNotes(config: MobileAppConfig | null, installedVersion: string): string[] {
    const latestOta = config?.latestOta;
    if (!latestOta || typeof latestOta !== 'object') return [];
    const ota = latestOta as { runtimeVersion?: unknown; notes?: unknown };
    if (readString(ota.runtimeVersion) !== installedVersion || !Array.isArray(ota.notes)) return [];
    return ota.notes
      .map((note) => readString(note).slice(0, MAX_RELEASE_NOTE_LENGTH))
      .filter((note) => note.length > 0)
      .slice(0, MAX_RELEASE_NOTES);
  }

  /** The critical quick update when it targets this app version (its runtime); null otherwise. */
  public readCriticalOta(config: MobileAppConfig | null, installedVersion: string): CriticalOta | null {
    const criticalOta = config?.criticalOta;
    if (!criticalOta || typeof criticalOta !== 'object') return null;
    const ota = criticalOta as { runtimeVersion?: unknown; createdAtMs?: unknown; reason?: unknown };
    const createdAtMs = readPositiveInteger(ota.createdAtMs);
    if (readString(ota.runtimeVersion) !== installedVersion || createdAtMs === null) return null;
    return { createdAtMs, reason: readString(ota.reason).slice(0, MAX_RELEASE_NOTE_LENGTH) || DEFAULT_CRITICAL_REASON };
  }

  /** What an iPhone can get now: the App Store's version, with the config's notes when they are about that version. */
  private readAppStoreRelease(config: MobileAppConfig, appStoreVersion: string | null): AppRelease | null {
    if (!appStoreVersion) return null;
    const configured = this.readRelease(config);
    const isSameVersion = configured?.version === appStoreVersion;
    return {
      version: appStoreVersion,
      versionCode: null,
      apkUrl: null,
      apkSha256: null,
      apkSizeBytes: null,
      releaseNotes: isSameVersion && configured ? configured.releaseNotes : [],
      releasedAtMs: isSameVersion && configured ? configured.releasedAtMs : null,
      otaAvailable: false,
      sideloadUpdates: false,
    };
  }

  /** Validates the release fields; null when the doc names no usable newer build (no version and no versionCode). */
  public readRelease(config: MobileAppConfig): AppRelease | null {
    const version = this.parseVersion(readString(config.latestVersion)) ? readString(config.latestVersion) : '';
    const versionCode = readPositiveInteger(config.latestVersionCode);
    if (!version && versionCode === null) return null;
    const apkSha256 = readString(config.apkSha256).toLowerCase();
    const releaseNotes = Array.isArray(config.releaseNotes)
      ? config.releaseNotes
        .map((note) => readString(note).slice(0, MAX_RELEASE_NOTE_LENGTH))
        .filter((note) => note.length > 0)
        .slice(0, MAX_RELEASE_NOTES)
      : [];
    return {
      version,
      versionCode,
      apkUrl: readHttpsUrl(config.apkUrl),
      apkSha256: SHA256_PATTERN.test(apkSha256) ? apkSha256 : null,
      apkSizeBytes: readPositiveInteger(config.apkSizeBytes),
      releaseNotes,
      releasedAtMs: readTimestampMs(config.releasedAt),
      otaAvailable: config.otaAvailable === true,
      sideloadUpdates: config.sideloadUpdates !== false,
    };
  }

  /** Android compares versionCode (the real APK key) when both sides have one; otherwise the semver names. */
  public isNewer(release: AppRelease, installed: number[] | null, installedVersionCode: number | null, platform: string): boolean {
    if (platform === 'android' && release.versionCode !== null && installedVersionCode !== null) {
      return release.versionCode > installedVersionCode;
    }
    const latest = this.parseVersion(release.version);
    return Boolean(latest && installed && this.compare(latest, installed) > 0);
  }

  /** "1.2.3" → [1, 2, 3]; anything else (empty, "1.x") → null, which never blocks. */
  public parseVersion(version: string): number[] | null {
    if (!/^\d+(\.\d+){0,3}$/.test(version)) return null;
    return version.split('.').map((part) => Number(part));
  }

  public compare(left: number[], right: number[]): number {
    const length = Math.max(left.length, right.length);
    for (let index = 0; index < length; index++) {
      const difference = (left[index] ?? 0) - (right[index] ?? 0);
      if (difference !== 0) return difference;
    }
    return 0;
  }

  private storeUrl(config: MobileAppConfig, platform: string): string {
    const configured = readString(platform === 'ios' ? config.iosStoreUrl : config.androidStoreUrl);
    if (STORE_URL_PATTERN.test(configured)) return configured;
    return platform === 'ios' ? IOS_STORE_APP_URL : ANDROID_STORE_URL;
  }

  private async loadConfig(): Promise<MobileAppConfig | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out reading siteConfig/mobileApp')), CONFIG_TIMEOUT_MS);
    });
    try {
      const snapshot = await Promise.race([getDoc(doc(db, 'siteConfig', 'mobileApp')), timeout]);
      return snapshot.exists() ? (snapshot.data() as MobileAppConfig) : null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}

export const appVersionService = AppVersionService.getInstance();
