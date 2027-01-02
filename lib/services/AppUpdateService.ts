import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Linking, Platform, type AppStateStatus, type EmitterSubscription } from 'react-native';
import { ANDROID_STORE_URL, IOS_STORE_APP_URL, IOS_STORE_URL, appVersionService, type AppRelease, type AppVersionCheck, type InstalledBuild, type MobileAppConfig } from './AppVersionService';
import { appUpdateStateMachine, type AppUpdateEvent } from './AppUpdateStateMachine';
import { appUpdatePolicy, type CriticalOta } from './AppUpdatePolicy';
import { otaUpdateService } from './OtaUpdateService';
import { nativeAppUpdateService, type ApkInstallEvent, type PlayUpdateInfo } from './NativeAppUpdateService';
import { DiagnosticLogService } from './DiagnosticLogService';
import { useAppUpdateStore, type AppUpdatePrompt } from '@/lib/store/useAppUpdateStore';
import { useCallStore } from '@/lib/store/useCallStore';
import { useGroupCallStore } from '@/lib/store/useGroupCallStore';
import { usePostSubmissionStore } from '@/lib/store/usePostSubmissionStore';
import { releaseHistoryService } from './ReleaseHistoryService';

const RECHECK_INTERVAL_MS = 10 * 60 * 1000;
/** Lets one sheet finish closing before the next one opens. */
const SHEET_SWAP_MS = 350;
const SNOOZE_MS = 24 * 60 * 60 * 1000;
/** If siteConfig/mobileApp doesn't answer in time, "What's new" still runs (without release notes). */
const WHATS_NEW_CONFIG_WAIT_MS = 8000;
const SNOOZE_KEY_PREFIX = 'ourlime_update_snoozed_until_';
const LAST_SEEN_BUILD_KEY = 'ourlime_last_seen_version_code';
const LAST_SEEN_OTA_KEY = 'ourlime_last_seen_update_id';
const ANDROID_MARKET_URL = 'market://details?id=com.ourlime.mobile';

const readStorage = async (key: string): Promise<string | null> => {
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = async (key: string, value: string): Promise<void> => {
  try {
    await AsyncStorage.setItem(key, value);
  } catch (error: unknown) {
    console.warn('[AppUpdateService.writeStorage] Error:', error instanceof Error ? error.message : error);
  }
};

const formatMegabytes = (bytes: number): string => `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;

/**
 * The one place the update flow lives (UI talks to it through useAppUpdate). Signals: a live listener on
 * siteConfig/mobileApp, a throttled foreground re-check (Firestore + EAS Update + Google Play on Play builds), app_update
 * pushes, and the Settings row. Updates are optional ("Later" is remembered for 24 h); only critical ones block
 * (AppUpdatePolicy, .agents/skills/app-updates/SKILL.md). A build Play serves is offered even before siteConfig/mobileApp names it. Releases are offered in a sheet; the APK path downloads, verifies and hands over to Android's installer, the
 * OTA path downloads only after "Update now" is tapped, then restarts into it. Nothing restarts, reloads or opens the installer on its own during a call
 * or an upload. Every failure falls back to "no update" so a broken update system never gets in the way.
 */
export class AppUpdateService {
  private static instance: AppUpdateService;
  private readonly logger = DiagnosticLogService.getInstance();
  private isStarted = false;
  private installed: InstalledBuild = { version: '', versionCode: null };
  private lastCheckedAt = 0;
  private hasHandledWhatsNew = false;
  /** "What's new" waiting for an update offer on screen to close (it is never dropped). */
  private hasPendingWhatsNew = false;
  /** An automatic prompt that waited for a call or upload to end. */
  private hasDeferredPrompt = false;
  /** Releases already offered automatically this session (the sheet doesn't pop up again on every snapshot). */
  private readonly promptedKeys = new Set<string>();
  private isAwaitingInstallPermission = false;
  private releaseSubscriptions: Array<() => void> = [];
  /** Google Play's last answer (Play builds); null when it has nothing newer or can't be asked. */
  private playUpdate: PlayUpdateInfo | null = null;
  private criticalOta: CriticalOta | null = null;
  /** The critical update that already triggered a check, so the live settings ask EAS once for each. */
  private checkedCriticalAtMs: number | null = null;

  private constructor() {}

  public static getInstance(): AppUpdateService {
    if (!AppUpdateService.instance) AppUpdateService.instance = new AppUpdateService();
    return AppUpdateService.instance;
  }

  /** Called once from the root layout (before sign-in too). Safe to call again. */
  public start(): void {
    if (this.isStarted) return;
    this.isStarted = true;
    try {
      this.installed = appVersionService.getInstalledBuild();
      useAppUpdateStore.setState({
        installedVersion: this.installed.version,
        installedVersionCode: this.installed.versionCode,
        canInstallInApp: nativeAppUpdateService.isAvailable(),
      });
      otaUpdateService.logLaunchState();

      const unsubscribeConfig = appVersionService.subscribe((config) => this.applyConfig(config));
      const appStateSubscription = AppState.addEventListener('change', (state) => this.handleAppStateChange(state));
      const unsubscribeCalls = useCallStore.subscribe(() => this.flushDeferredPrompt());
      const unsubscribeGroupCalls = useGroupCallStore.subscribe((state, before) => { if (state.call !== before.call) this.flushDeferredPrompt(); });
      const unsubscribeUploads = usePostSubmissionStore.subscribe(() => this.flushDeferredPrompt());
      const progressSubscription = nativeAppUpdateService.onProgress((progress) => this.dispatch({ type: 'download_progress', ...progress }));
      const installSubscription = nativeAppUpdateService.onInstallStatus((event) => this.handleInstallStatus(event));
      this.releaseSubscriptions = [
        unsubscribeConfig,
        () => appStateSubscription.remove(),
        unsubscribeCalls,
        unsubscribeGroupCalls,
        unsubscribeUploads,
        () => this.removeSubscription(progressSubscription),
        () => this.removeSubscription(installSubscription),
      ];

      setTimeout(() => {
        if (!this.hasHandledWhatsNew) void this.handleWhatsNew(null);
      }, WHATS_NEW_CONFIG_WAIT_MS);
      void this.refresh(false);
    } catch (error: unknown) {
      console.warn('[AppUpdateService.start] Error:', error instanceof Error ? error.message : error);
    }
  }

  public stop(): void {
    this.releaseSubscriptions.forEach((release) => release());
    this.releaseSubscriptions = [];
    this.isStarted = false;
  }

  private removeSubscription(subscription: EmitterSubscription | null): void {
    subscription?.remove();
  }

  private dispatch(event: AppUpdateEvent): void {
    const current = useAppUpdateStore.getState();
    const next = appUpdateStateMachine.transition(current, event);
    if (next === current) return;
    if (next.status !== current.status) {
      this.logger.info('AppUpdateService', 'status', { from: current.status, to: next.status, event: event.type, source: next.source ?? 'none' });
    }
    useAppUpdateStore.setState(next);
    this.syncMandatory();
  }

  /**
   * People keep using the app whatever update is out. Only a critical quick update keeps the sheet up; a critical store
   * release has its own screen (AppUpdateRequiredModal).
   */
  private syncMandatory(): void {
    const state = useAppUpdateStore.getState();
    const isMandatory = appUpdatePolicy.isBlocking({
      status: state.status,
      source: state.source,
      criticalOta: this.criticalOta,
      runningCreatedAtMs: otaUpdateService.getRunningCreatedAtMs(),
    });
    const criticalReason = isMandatory ? this.criticalOta?.reason ?? '' : '';
    if (state.isMandatory !== isMandatory || state.criticalReason !== criticalReason) useAppUpdateStore.setState({ isMandatory, criticalReason });
  }

  private needsCriticalOta(): boolean {
    return appUpdatePolicy.needsCriticalOta(this.criticalOta, otaUpdateService.getRunningCreatedAtMs());
  }

  private setPrompt(prompt: AppUpdatePrompt): void {
    useAppUpdateStore.setState({ prompt });
  }

  /** A call or an upload in flight: nothing restarts the app or opens the installer on its own until it ends. */
  public isAppBusy(): boolean {
    const call = useCallStore.getState();
    const isInCall = call.session !== null || (call.connectionStatus !== 'idle' && call.connectionStatus !== 'error') || useGroupCallStore.getState().call !== null;
    const isUploading = usePostSubmissionStore.getState().submission?.status === 'running';
    return isInCall || isUploading;
  }

  // ── Signals ──────────────────────────────────────────────────────────────────

  private applyConfig(config: MobileAppConfig | null): void {
    const versionCheck = this.withPlayUpdate(appVersionService.evaluate(this.installed.version, config, Platform.OS, this.installed.versionCode, appVersionService.getAppStoreVersion()));
    this.criticalOta = appVersionService.readCriticalOta(config, this.installed.version);
    this.dispatch({ type: 'check_finished', versionCheck, otaReady: otaUpdateService.hasPendingUpdate(), isOtaCritical: this.needsCriticalOta() });
    useAppUpdateStore.setState({ otaNotes: appVersionService.readOtaNotes(config, this.installed.version) });
    this.syncMandatory();
    if (!this.hasHandledWhatsNew) void this.handleWhatsNew(config ? appVersionService.readRelease(config) : null);
    void this.maybePromptAutomatically();
    // Marked critical while the app is open: look for it now, not at the next foreground check.
    if (this.criticalOta && this.needsCriticalOta() && this.checkedCriticalAtMs !== this.criticalOta.createdAtMs) {
      this.checkedCriticalAtMs = this.criticalOta.createdAtMs;
      void this.refresh(false);
    }
  }

  private handleAppStateChange(state: AppStateStatus): void {
    if (state !== 'active') return;
    if (this.isAwaitingInstallPermission) void this.resumeAfterPermission();
    if (Date.now() - this.lastCheckedAt > RECHECK_INTERVAL_MS) void this.refresh(false);
  }

  /** Re-reads siteConfig/mobileApp and asks EAS Update; the safety net when the live listener is offline. */
  public async refresh(isManual: boolean): Promise<void> {
    this.lastCheckedAt = Date.now();
    if (isManual) this.dispatch({ type: 'check_started' });
    try {
      const [configCheck, otaResult] = await Promise.all([appVersionService.check(), otaUpdateService.check(), this.refreshPlayUpdate()]);
      const versionCheck = this.withPlayUpdate(configCheck);
      const isOtaCritical = this.needsCriticalOta();
      this.dispatch({ type: 'check_finished', versionCheck, otaReady: otaUpdateService.hasPendingUpdate(), isOtaCritical, isOtaGone: otaResult === 'none' });
      const state = useAppUpdateStore.getState();
      // A JavaScript-only update is offered when there's no new APK to install for this device, or when it is critical. It is only downloaded
      // after the person taps "Update now": a downloaded update would otherwise be applied on the next cold start.
      if (otaResult === 'available' && (state.status === 'up_to_date' || isOtaCritical)) this.dispatch({ type: 'ota_found', isCritical: isOtaCritical });
      // A quick-update check that got no answer must not read as "You're up to date" when someone asked to check.
      else if (otaResult === 'failed' && isManual && state.status === 'up_to_date') {
        const reason = otaUpdateService.lastCheckError ? ` (${otaUpdateService.lastCheckError.slice(0, 160)})` : '';
        this.dispatch({ type: 'failed', message: `Could not check for quick updates. Check your connection and try again.${reason}` });
      }
      await this.maybePromptAutomatically();
    } catch (error: unknown) {
      console.warn('[AppUpdateService.refresh] Error:', error instanceof Error ? error.message : error);
      if (isManual) this.dispatch({ type: 'failed', message: 'Could not check for updates. Try again later.' });
    }
  }

  private async refreshPlayUpdate(): Promise<void> {
    const info = await nativeAppUpdateService.checkPlayUpdate();
    const isNewer = info !== null && info.isAvailable && (this.installed.versionCode === null || info.versionCode > this.installed.versionCode);
    this.playUpdate = isNewer ? info : null;
    if (info) this.logger.info('AppUpdateService', 'play-check', { isAvailable: info.isAvailable, versionCode: info.versionCode, stalenessDays: info.stalenessDays ?? -1 });
  }

  /** siteConfig/mobileApp wins (it carries notes and the minimum version); Play fills in when the config is behind. */
  private withPlayUpdate(versionCheck: AppVersionCheck): AppVersionCheck {
    if (versionCheck.status !== 'supported' || !this.playUpdate) return versionCheck;
    const release: AppRelease = {
      version: '',
      versionCode: this.playUpdate.versionCode,
      apkUrl: null,
      apkSha256: null,
      apkSizeBytes: null,
      releaseNotes: [],
      releasedAtMs: null,
      otaAvailable: false,
      sideloadUpdates: false,
    };
    return {
      status: 'update_available',
      installedVersion: this.installed.version,
      installedVersionCode: this.installed.versionCode,
      storeUrl: ANDROID_STORE_URL,
      release,
    };
  }

  /** From an app_update push: a push for a build this device already has is ignored. */
  public isStalePush(versionCode: number | null): boolean {
    return versionCode !== null && this.installed.versionCode !== null && this.installed.versionCode >= versionCode;
  }

  /** A quick-update push for another runtime, or for the update already running, is ignored. */
  public isStaleOtaPush(runtimeVersion: string | null, updateId: string | null): boolean {
    const runningRuntime = otaUpdateService.getRuntimeVersion();
    if (runtimeVersion && runningRuntime && runtimeVersion !== runningRuntime) return true;
    return updateId !== null && updateId === otaUpdateService.getRunningUpdateIdOrNull();
  }

  public openFromPush(versionCode: number | null): void {
    if (this.isStalePush(versionCode)) return;
    this.openSheet();
  }

  // ── Sheet ────────────────────────────────────────────────────────────────────

  /** Settings row / push / banner: shows the sheet even if "Later" was picked, and checks again. */
  public openSheet(): void {
    useAppUpdateStore.setState({ isSheetVisible: true, sheetMode: 'update' });
    const { status } = useAppUpdateStore.getState();
    if (status === 'idle' || status === 'up_to_date' || status === 'error') void this.refresh(true);
  }

  /** "Later" (or closing the sheet): this update is snoozed for 24 h; a newer one prompts again right away. */
  public dismissSheet(): void {
    const state = useAppUpdateStore.getState();
    // A critical update can't be put off; "What's new" can always be closed.
    if (state.sheetMode === 'update' && state.isMandatory) {
      useAppUpdateStore.setState({ prompt: 'none' });
      return;
    }
    useAppUpdateStore.setState({ isSheetVisible: false, prompt: 'none' });
    const offerKey = state.sheetMode === 'update' ? this.offerKey() : null;
    if (offerKey) void writeStorage(`${SNOOZE_KEY_PREFIX}${offerKey}`, String(Date.now() + SNOOZE_MS));
    // "What's new" that waited behind an update offer shows once that sheet closes.
    if (state.sheetMode === 'update' && this.hasPendingWhatsNew) {
      this.hasPendingWhatsNew = false;
      setTimeout(() => this.showWhatsNew(), SHEET_SWAP_MS);
    } else if (state.sheetMode === 'whats_new') {
      // An update found while "What's new" was open could not show over it.
      setTimeout(() => void this.maybePromptAutomatically(), SHEET_SWAP_MS);
    }
  }

  /** Names the update on offer, so "Later" and "already shown" count for that update only; null when nothing is offered. */
  private offerKey(): string | null {
    const { status, source, release } = useAppUpdateStore.getState();
    if (!['available', 'downloading', 'verifying', 'ready_to_restart', 'ready_to_install'].includes(status)) return null;
    if (source === 'ota') return `ota_${otaUpdateService.availableUpdateId ?? 'latest'}`;
    return release ? String(release.versionCode ?? release.version) : null;
  }

  private async isSnoozed(offerKey: string): Promise<boolean> {
    const until = Number(await readStorage(`${SNOOZE_KEY_PREFIX}${offerKey}`));
    return Number.isFinite(until) && until > Date.now();
  }

  private async maybePromptAutomatically(): Promise<void> {
    const state = useAppUpdateStore.getState();
    if (state.isSheetVisible || state.versionCheck.status === 'update_required') return;
    const isReleaseOffer = state.status === 'available' && state.source === null && state.release !== null;
    const isOtaOffer = state.status === 'available' && state.source === 'ota';
    const isRestartOffer = state.status === 'ready_to_restart';
    if (!isReleaseOffer && !isOtaOffer && !isRestartOffer) return;
    const offerKey = this.offerKey();
    if (!offerKey) return;
    // A critical update shows every time; any other is shown once, and not for 24 h after "Later".
    if (!state.isMandatory) {
      if (this.promptedKeys.has(offerKey) || await this.isSnoozed(offerKey)) return;
      // The offer may have changed, or been shown by another signal, while the phone's storage was read.
      if (this.offerKey() !== offerKey || this.promptedKeys.has(offerKey)) return;
      const current = useAppUpdateStore.getState();
      if (current.isSheetVisible || current.versionCheck.status === 'update_required') return;
    }
    if (this.isAppBusy()) {
      this.hasDeferredPrompt = true;
      return;
    }
    this.promptedKeys.add(offerKey);
    useAppUpdateStore.setState({ isSheetVisible: true, sheetMode: 'update' });
  }

  private flushDeferredPrompt(): void {
    if (!this.hasDeferredPrompt || this.isAppBusy()) return;
    this.hasDeferredPrompt = false;
    void this.maybePromptAutomatically();
  }

  // ── What's new ───────────────────────────────────────────────────────────────

  /** Once after the build (or the OTA update) changes; a fresh install only records what it runs. */
  private async handleWhatsNew(release: AppRelease | null): Promise<void> {
    if (this.hasHandledWhatsNew) return;
    this.hasHandledWhatsNew = true;
    try {
      const buildKey = String(this.installed.versionCode ?? this.installed.version);
      const updateId = otaUpdateService.getRunningUpdateId();
      const [lastBuild, lastUpdateId] = await Promise.all([readStorage(LAST_SEEN_BUILD_KEY), readStorage(LAST_SEEN_OTA_KEY)]);
      await writeStorage(LAST_SEEN_BUILD_KEY, buildKey);
      if (updateId) await writeStorage(LAST_SEEN_OTA_KEY, updateId);
      const isNewBuild = lastBuild !== null && lastBuild !== buildKey;
      const isNewOta = !isNewBuild && updateId !== null && lastUpdateId !== null && lastUpdateId !== updateId;
      if (!isNewBuild && !isNewOta) return;
      if (isNewBuild) void nativeAppUpdateService.clearDownloads();
      // The newest entry in lib/releaseHistory.json for this version ships inside this bundle, so it describes what is
      // running, OTA included; siteConfig/mobileApp's notes are the fallback for bundles published without them.
      const bundledEntry = releaseHistoryService.getLatestFor(this.installed.version);
      const bundledNotes = bundledEntry?.notes ?? [];
      const notesMatchThisBuild = release !== null
        && ((release.versionCode !== null && release.versionCode === this.installed.versionCode) || release.version === this.installed.version);
      useAppUpdateStore.setState({
        // A quick update keeps the app's version number, so repeating it ("What's new in Ourlime 1.3.2" every time) says nothing new.
        whatsNewVersion: bundledEntry?.kind === 'ota' ? '' : this.installed.version,
        whatsNewNotes: bundledNotes.length > 0 ? bundledNotes : notesMatchThisBuild ? release.releaseNotes : [],
      });
      this.logger.info('AppUpdateService', 'whats-new', { build: buildKey, isNewOta });
      this.showWhatsNew();
    } catch (error: unknown) {
      console.warn('[AppUpdateService.handleWhatsNew] Error:', error instanceof Error ? error.message : error);
    }
  }

  /**
   * Shows "What's new" now, unless a real update offer or download is on screen: then it waits for that sheet to
   * close. A sheet that only says "You're up to date" (e.g. opened from the update push after the update already
   * ran) is replaced, so the release notes are never skipped.
   */
  private showWhatsNew(): void {
    const state = useAppUpdateStore.getState();
    const isShowingUpdateFlow = state.isSheetVisible && state.sheetMode === 'update'
      && !['idle', 'checking', 'up_to_date'].includes(state.status);
    if (isShowingUpdateFlow) { this.hasPendingWhatsNew = true; return; }
    useAppUpdateStore.setState({ isSheetVisible: true, sheetMode: 'whats_new' });
  }

  // ── Update actions ───────────────────────────────────────────────────────────

  /** "Update now" / "Restart now" / "Install": continues the flow from wherever it is. */
  public async startUpdate(): Promise<void> {
    const state = useAppUpdateStore.getState();
    if (state.status === 'ready_to_restart') return this.restart();
    if (state.status === 'ready_to_install') return this.install();
    if (state.status !== 'available' && state.status !== 'error') return;
    if (state.source === 'ota') return this.downloadOta();
    const release = state.release;
    if (!release) return;
    if (this.canDownloadApk(release)) return this.startApkDownload(false);
    return this.openExternalUpdate(release);
  }

  private canDownloadApk(release: AppRelease): boolean {
    return Platform.OS === 'android'
      && nativeAppUpdateService.isAvailable()
      && release.sideloadUpdates
      && release.apkUrl !== null
      && release.apkSha256 !== null
      && release.apkSizeBytes !== null;
  }

  /**
   * No APK installer (iOS, Play builds, older binaries): Ourlime's page in the Play Store (or the App Store link),
   * where the person taps Update; the APK link on sideload builds.
   */
  public async openExternalUpdate(release: AppRelease | null): Promise<void> {
    const state = useAppUpdateStore.getState();
    const storeUrl = state.versionCheck.status === 'supported' ? (Platform.OS === 'ios' ? IOS_STORE_APP_URL : ANDROID_STORE_URL) : state.versionCheck.storeUrl;
    const isSideload = nativeAppUpdateService.getDistribution() === 'sideload';
    const urls = Platform.OS === 'android' && isSideload && release?.apkUrl && release.sideloadUpdates
      ? [release.apkUrl]
      : storeUrl === ANDROID_STORE_URL ? [ANDROID_MARKET_URL, ANDROID_STORE_URL]
        : storeUrl === IOS_STORE_APP_URL ? [IOS_STORE_APP_URL, IOS_STORE_URL] : [storeUrl];
    for (const url of urls) {
      try {
        await Linking.openURL(url);
        return;
      } catch (error: unknown) {
        console.warn('[AppUpdateService.openExternalUpdate] Error:', error instanceof Error ? error.message : error);
      }
    }
  }

  private async downloadOta(): Promise<void> {
    this.dispatch({ type: 'download_started', source: 'ota', totalBytes: 0 });
    try {
      const isReady = await otaUpdateService.download();
      if (isReady) {
        this.dispatch({ type: 'ota_ready' });
        // Still watching the download: restart straight into it (restart() waits out a call or upload). If they hid the
        // sheet to keep using Ourlime, nothing restarts under them; the update is applied the next time the app opens.
        const { isSheetVisible, sheetMode } = useAppUpdateStore.getState();
        if (isSheetVisible && sheetMode === 'update') await this.restart();
      } else {
        // Withdrawn since it was offered. An error can always be closed, so a critical update never traps anyone here.
        this.dispatch({ type: 'failed', message: 'This update is not available right now. Try again later.' });
      }
    } catch (error: unknown) {
      console.warn('[AppUpdateService.downloadOta] Error:', error instanceof Error ? error.message : error);
      this.dispatch({ type: 'failed', message: 'The update could not be downloaded. Check your connection and try again.' });
    }
  }

  private async restart(): Promise<void> {
    if (this.isAppBusy()) {
      this.setPrompt('busy');
      return;
    }
    try {
      await otaUpdateService.restart();
    } catch (error: unknown) {
      console.warn('[AppUpdateService.restart] Error:', error instanceof Error ? error.message : error);
      this.dispatch({ type: 'failed', message: 'Ourlime could not restart. Close and reopen the app to finish updating.' });
    }
  }

  /** The metered-data question was answered "Download anyway". */
  public confirmMeteredDownload(): void {
    this.setPrompt('none');
    void this.startApkDownload(true);
  }

  public dismissPrompt(): void {
    this.isAwaitingInstallPermission = false;
    this.setPrompt('none');
  }

  public async openInstallPermissionSettings(): Promise<void> {
    this.isAwaitingInstallPermission = true;
    try {
      await nativeAppUpdateService.openInstallPermissionSettings();
    } catch (error: unknown) {
      this.isAwaitingInstallPermission = false;
      this.dispatch({ type: 'failed', message: error instanceof Error ? error.message : 'Android settings could not be opened.' });
    }
  }

  /** Back from Android settings: carry on where the flow stopped if "Install unknown apps" is now allowed. */
  private async resumeAfterPermission(): Promise<void> {
    if (!(await nativeAppUpdateService.canInstallPackages())) return;
    this.isAwaitingInstallPermission = false;
    this.setPrompt('none');
    const { status } = useAppUpdateStore.getState();
    if (status === 'ready_to_install') await this.install();
    else if (status === 'available' || status === 'error') await this.startApkDownload(true);
  }

  private async startApkDownload(allowMetered: boolean): Promise<void> {
    const release = useAppUpdateStore.getState().release;
    if (!release?.apkUrl || !release.apkSha256 || !release.apkSizeBytes) return;
    // Ask for "Install unknown apps" first, so nobody downloads 400+ MB and then hits a wall.
    if (!(await nativeAppUpdateService.canInstallPackages())) {
      this.setPrompt('install_permission');
      return;
    }
    if (!allowMetered && await nativeAppUpdateService.isMeteredConnection()) {
      this.setPrompt('metered_download');
      return;
    }
    this.setPrompt('none');
    this.dispatch({ type: 'download_started', source: 'apk', totalBytes: release.apkSizeBytes });
    try {
      const apkPath = await nativeAppUpdateService.downloadApk(release.apkUrl, release.apkSha256, release.apkSizeBytes);
      this.dispatch({ type: 'verify_started' });
      await nativeAppUpdateService.verifyApk(apkPath);
      this.dispatch({ type: 'apk_ready', apkPath });
      await this.install();
    } catch (error: unknown) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code === 'UPDATE_CANCELLED') {
        this.dispatch({ type: 'download_cancelled' });
        return;
      }
      if (code === 'UPDATE_INSTALL_PERMISSION') {
        this.setPrompt('install_permission');
        return;
      }
      this.dispatch({ type: 'failed', message: error instanceof Error ? error.message : 'The update could not be downloaded.' });
    }
  }

  public async cancelDownload(): Promise<void> {
    if (useAppUpdateStore.getState().source !== 'apk') return;
    await nativeAppUpdateService.cancelDownload();
  }

  private async install(): Promise<void> {
    const { apkPath, status } = useAppUpdateStore.getState();
    if (!apkPath || status !== 'ready_to_install') return;
    if (this.isAppBusy()) {
      this.setPrompt('busy');
      return;
    }
    if (!(await nativeAppUpdateService.canInstallPackages())) {
      this.setPrompt('install_permission');
      return;
    }
    this.dispatch({ type: 'install_started' });
    try {
      await nativeAppUpdateService.installApk(apkPath);
    } catch (error: unknown) {
      this.dispatch({ type: 'failed', message: error instanceof Error ? error.message : 'The update could not be installed.' });
    }
  }

  private handleInstallStatus(event: ApkInstallEvent): void {
    this.logger.info('AppUpdateService', 'install:status', { status: event.status });
    if (event.status === 'aborted') this.dispatch({ type: 'install_cancelled' });
    else if (event.status === 'failure') this.dispatch({ type: 'failed', message: event.message || 'Android could not install the update.' });
  }

  /** Size line for the sheet and the metered-data question. */
  public describeSize(release: AppRelease | null): string {
    return release?.apkSizeBytes ? formatMegabytes(release.apkSizeBytes) : '';
  }
}

export const appUpdateService = AppUpdateService.getInstance();
