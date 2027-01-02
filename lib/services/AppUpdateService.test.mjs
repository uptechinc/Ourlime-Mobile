/* global setTimeout */
import { beforeEach, describe, expect, mock, test } from 'bun:test';

const DAY_MS = 24 * 60 * 60 * 1000;
const storage = new Map();
let configListener = () => undefined;
let config = {};
let update = null;
let finishDownload = () => undefined;
let isDownloadNew = true;
const restarts = [];

const idleStore = (state) => ({ getState: () => state, subscribe: () => () => undefined });

mock.module('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async (key) => storage.get(key) ?? null, setItem: async (key, value) => { storage.set(key, value); } },
}));
mock.module('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { addEventListener: () => ({ remove: () => undefined }) },
  Linking: { openURL: async () => undefined },
}));
mock.module('expo-constants', () => ({ default: { expoConfig: { version: '1.3.5' } } }));
mock.module('expo-application', () => ({ nativeBuildVersion: '14' }));
mock.module('@/lib/firebaseConfig', () => ({ db: {} }));
mock.module('firebase/firestore', () => ({
  doc: () => 'siteConfig/mobileApp',
  getDoc: async () => ({ exists: () => true, data: () => config }),
  onSnapshot: (_reference, onNext) => { configListener = () => onNext({ exists: () => true, data: () => config }); return () => undefined; },
}));
mock.module('./OtaUpdateService', () => ({
  otaUpdateService: {
    availableUpdateId: null,
    isDownloaded: false,
    logLaunchState: () => undefined,
    getRunningUpdateId: () => 'running',
    getRunningCreatedAtMs: () => 1000,
    hasPendingUpdate() { return this.isDownloaded; },
    async check() { this.availableUpdateId = update; return update ? 'available' : 'none'; },
    async download() { await new Promise((resolve) => { finishDownload = resolve; }); this.isDownloaded = isDownloadNew; return isDownloadNew; },
    restart: async () => { restarts.push('restart'); },
  },
}));
mock.module('./NativeAppUpdateService', () => ({
  nativeAppUpdateService: { isAvailable: () => false, onProgress: () => null, onInstallStatus: () => null, checkPlayUpdate: async () => null, getDistribution: () => 'play', clearDownloads: async () => undefined },
}));
mock.module('./DiagnosticLogService', () => ({ DiagnosticLogService: { getInstance: () => ({ info: () => undefined, warn: () => undefined }) } }));
mock.module('./ReleaseHistoryService', () => ({ releaseHistoryService: { getLatestFor: () => null } }));
mock.module('@/lib/store/useCallStore', () => ({ useCallStore: idleStore({ session: null, connectionStatus: 'idle' }) }));
mock.module('@/lib/store/useGroupCallStore', () => ({ useGroupCallStore: idleStore({ call: null }) }));
mock.module('@/lib/store/usePostSubmissionStore', () => ({ usePostSubmissionStore: idleStore({ submission: null }) }));

const { AppUpdateService } = await import('./AppUpdateService.ts');
const { otaUpdateService } = await import('./OtaUpdateService');
const { useAppUpdateStore } = await import('@/lib/store/useAppUpdateStore');
const initialState = useAppUpdateStore.getState();

const settle = (milliseconds = 15) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const CRITICAL_OTA = { runtimeVersion: '1.3.5', createdAtMs: 2000, reason: 'Messages were not being saved.' };
/** A fresh launch: memory is gone, the phone's storage stays. */
const launch = async () => {
  AppUpdateService.instance = undefined;
  useAppUpdateStore.setState(initialState, true);
  const service = AppUpdateService.getInstance();
  service.start();
  configListener();
  await settle();
  return service;
};
const sheet = () => useAppUpdateStore.getState();

describe('AppUpdateService', () => {
  beforeEach(() => {
    storage.clear();
    config = { latestVersion: '1.3.5', latestVersionCode: 14 };
    update = null;
    isDownloadNew = true;
    restarts.length = 0;
    otaUpdateService.isDownloaded = false;
  });

  test('a quick update can wait: Later closes it for a day, and a newer one asks again', async () => {
    update = 'update-a';
    const service = await launch();
    expect(sheet().isSheetVisible).toBe(true);
    expect(sheet().isMandatory).toBe(false);
    service.dismissSheet();
    expect(sheet().isSheetVisible).toBe(false);
    await service.refresh(false);
    expect(sheet().isSheetVisible).toBe(false);

    await launch();
    expect(sheet().isSheetVisible).toBe(false);

    update = 'update-b';
    await launch();
    expect(sheet().isSheetVisible).toBe(true);
  });

  test('after a day the same update is offered again', async () => {
    update = 'update-a';
    (await launch()).dismissSheet();
    await settle();
    for (const [key, value] of storage) if (key.includes('snoozed')) storage.set(key, String(Number(value) - DAY_MS - 1000));
    await launch();
    expect(sheet().isSheetVisible).toBe(true);
  });

  test('a store release can wait too', async () => {
    config = { latestVersion: '1.4.0', latestVersionCode: 15 };
    const service = await launch();
    expect(sheet().isSheetVisible).toBe(true);
    expect(sheet().isMandatory).toBe(false);
    service.dismissSheet();
    expect(sheet().isSheetVisible).toBe(false);
    await launch();
    expect(sheet().isSheetVisible).toBe(false);
  });

  test('hiding the download never restarts the app under the person', async () => {
    update = 'update-a';
    const service = await launch();
    const updating = service.startUpdate();
    await settle();
    expect(sheet().status).toBe('downloading');
    service.dismissSheet();
    finishDownload();
    await updating;
    await settle();
    expect(restarts).toEqual([]);
    expect(sheet().isSheetVisible).toBe(false);
    expect(sheet().status).toBe('ready_to_restart');
  });

  test('watching the download restarts into the update', async () => {
    update = 'update-a';
    const service = await launch();
    const updating = service.startUpdate();
    await settle();
    finishDownload();
    await updating;
    expect(restarts).toEqual(['restart']);
  });

  test('a critical quick update stays up with its reason, even after Later', async () => {
    update = 'update-a';
    (await launch()).dismissSheet();
    await settle();
    config = { ...config, criticalOta: { runtimeVersion: '1.3.5', createdAtMs: 2000, reason: 'Messages were not being saved.' } };
    const service = await launch();
    expect(sheet().isSheetVisible).toBe(true);
    expect(sheet().isMandatory).toBe(true);
    expect(sheet().criticalReason).toBe('Messages were not being saved.');
    service.dismissSheet();
    expect(sheet().isSheetVisible).toBe(true);
  });

  test('a critical quick update is offered before a store release', async () => {
    update = 'update-a';
    config = { latestVersion: '1.4.0', latestVersionCode: 15, criticalOta: { runtimeVersion: '1.3.5', createdAtMs: 2000, reason: 'Messages were not being saved.' } };
    await launch();
    expect(sheet().source).toBe('ota');
    expect(sheet().release).toBeNull();
    expect(sheet().isMandatory).toBe(true);
  });

  test('a critical update withdrawn before the download locks nobody in', async () => {
    update = 'update-a';
    isDownloadNew = false;
    config = { ...config, criticalOta: CRITICAL_OTA };
    const service = await launch();
    expect(sheet().isMandatory).toBe(true);
    const updating = service.startUpdate();
    await settle();
    finishDownload();
    await updating;
    expect(sheet().status).toBe('error');
    service.dismissSheet();
    expect(sheet().isSheetVisible).toBe(false);
  });

  test('a critical update withdrawn while on offer is dropped at the next check', async () => {
    update = 'update-a';
    config = { ...config, criticalOta: CRITICAL_OTA };
    const service = await launch();
    expect(sheet().isMandatory).toBe(true);
    update = null;
    await service.refresh(false);
    expect(sheet().status).toBe('up_to_date');
    expect(sheet().isMandatory).toBe(false);
  });

  test('an update marked critical while the app is open shows at once', async () => {
    const service = await launch();
    expect(sheet().isSheetVisible).toBe(false);
    update = 'update-a';
    config = { ...config, criticalOta: CRITICAL_OTA };
    configListener();
    await settle();
    expect(sheet().isSheetVisible).toBe(true);
    expect(sheet().isMandatory).toBe(true);
    expect(service.isAppBusy()).toBe(false);
  });

  test('an update found behind "What\'s new" shows once that closes', async () => {
    update = 'update-a';
    config = { ...config, criticalOta: CRITICAL_OTA };
    const service = await launch();
    useAppUpdateStore.setState({ isSheetVisible: true, sheetMode: 'whats_new' });
    service.dismissSheet();
    await settle(400);
    expect(sheet().isSheetVisible).toBe(true);
    expect(sheet().sheetMode).toBe('update');
  });

  test('"What\'s new" opening after Hide does not let the download restart the app', async () => {
    update = 'update-a';
    const service = await launch();
    const updating = service.startUpdate();
    await settle();
    service.dismissSheet();
    useAppUpdateStore.setState({ isSheetVisible: true, sheetMode: 'whats_new' });
    finishDownload();
    await updating;
    expect(restarts).toEqual([]);
  });

  test('a critical mark blocks nobody when there is nothing to install', async () => {
    config = { ...config, criticalOta: { runtimeVersion: '1.3.5', createdAtMs: 2000, reason: 'Messages were not being saved.' } };
    await launch();
    expect(sheet().isSheetVisible).toBe(false);
    expect(sheet().isMandatory).toBe(false);
  });
});
