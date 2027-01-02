import { describe, expect, mock, test } from 'bun:test';

let configSnapshot = { exists: () => false, data: () => undefined };
let getDocBehaviour = async () => configSnapshot;

mock.module('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));
mock.module('react-native', () => ({ Platform: { OS: 'android' } }));
mock.module('expo-application', () => ({ nativeBuildVersion: '4' }));
mock.module('@/lib/firebaseConfig', () => ({ db: {} }));
mock.module('firebase/firestore', () => ({
  doc: (_db, ...path) => path.join('/'),
  getDoc: (reference) => getDocBehaviour(reference),
  onSnapshot: () => () => undefined,
}));

const { appVersionService } = await import('./AppVersionService.ts');

describe('AppVersionService', () => {
  test('compares versions segment by segment', () => {
    const parse = (version) => appVersionService.parseVersion(version);
    expect(appVersionService.compare(parse('1.10.0'), parse('1.9.9'))).toBeGreaterThan(0);
    expect(appVersionService.compare(parse('1.0'), parse('1.0.0'))).toBe(0);
    expect(appVersionService.compare(parse('1.0.0'), parse('1.0.1'))).toBeLessThan(0);
    expect(parse('1.x')).toBeNull();
    expect(parse('')).toBeNull();
  });

  test('blocks only builds older than the minimum', () => {
    expect(appVersionService.evaluate('1.0.0', { minimumVersion: '1.0.0' }, 'android')).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('1.2.0', { minimumVersion: '1.1.0' }, 'android')).toEqual({ status: 'supported' });
    const blocked = appVersionService.evaluate('1.0.0', { minimumVersion: '1.1.0' }, 'android');
    expect(blocked.status).toBe('update_required');
    expect(blocked.storeUrl).toBe('https://play.google.com/store/apps/details?id=com.ourlime.mobile');
    expect(blocked.release).toBeNull();
  });

  test('missing or malformed config never blocks', () => {
    expect(appVersionService.evaluate('1.0.0', null, 'android')).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('1.0.0', {}, 'android')).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('1.0.0', { minimumVersion: 2 }, 'android')).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('', { minimumVersion: '9.0.0' }, 'android')).toEqual({ status: 'supported' });
  });

  test('uses configured store links only when they are store or https URLs', () => {
    const ios = appVersionService.evaluate('1.0.0', { minimumVersion: '2.0.0', iosStoreUrl: 'itms-apps://apps.apple.com/app/id1' }, 'ios', null, '2.0.0');
    expect(ios.storeUrl).toBe('itms-apps://apps.apple.com/app/id1');
    const unsafe = appVersionService.evaluate('1.0.0', { minimumVersion: '2.0.0', androidStoreUrl: 'javascript:alert(1)' }, 'android');
    expect(unsafe.storeUrl).toBe('https://play.google.com/store/apps/details?id=com.ourlime.mobile');
    const iosFallback = appVersionService.evaluate('1.0.0', { minimumVersion: '2.0.0' }, 'ios', null, '2.0.0');
    expect(iosFallback.storeUrl).toBe('itms-apps://apps.apple.com/app/id6842477470');
  });

  test('check() reads siteConfig/mobileApp and fails open when it cannot', async () => {
    configSnapshot = { exists: () => true, data: () => ({ minimumVersion: '1.5.0', updateMessage: 'Please update.' }) };
    const blocked = await appVersionService.check();
    expect(blocked.status).toBe('update_required');
    expect(blocked.message).toBe('Please update.');

    getDocBehaviour = async () => { throw new Error('permission-denied'); };
    expect(await appVersionService.check()).toEqual({ status: 'supported' });
  });
  const HASH = 'a'.repeat(64);
  const releaseConfig = (overrides = {}) => ({
    latestVersion: '1.2.0',
    latestVersionCode: 5,
    apkUrl: 'https://firebasestorage.googleapis.com/v0/b/app/o/Ourlime.apk',
    apkSha256: HASH.toUpperCase(),
    apkSizeBytes: 470000000,
    releaseNotes: ['Faster feeds', '  ', 42, 'Trim videos before posting'],
    releasedAt: { toMillis: () => 1700000000000 },
    ...overrides,
  });

  test('offers a newer release by versionCode on Android', () => {
    const offer = appVersionService.evaluate('1.1.2', releaseConfig(), 'android', 4);
    expect(offer.status).toBe('update_available');
    expect(offer.release).toEqual({
      version: '1.2.0',
      versionCode: 5,
      apkUrl: 'https://firebasestorage.googleapis.com/v0/b/app/o/Ourlime.apk',
      apkSha256: HASH,
      apkSizeBytes: 470000000,
      releaseNotes: ['Faster feeds', 'Trim videos before posting'],
      releasedAtMs: 1700000000000,
      otaAvailable: false,
      sideloadUpdates: true,
    });
    // Same or older versionCode: nothing to offer, even if the name looks newer.
    expect(appVersionService.evaluate('1.1.2', releaseConfig({ latestVersionCode: 4 }), 'android', 4)).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('1.1.2', releaseConfig({ latestVersionCode: 3, latestVersion: '9.0.0' }), 'android', 4)).toEqual({ status: 'supported' });
  });

  test('falls back to the version name when versionCode is unknown or on iOS', () => {
    expect(appVersionService.evaluate('1.1.2', releaseConfig(), 'android', null).status).toBe('update_available');
    expect(appVersionService.evaluate('1.2.0', releaseConfig(), 'android', null)).toEqual({ status: 'supported' });
  });

  test('offers iPhones only what the App Store has', () => {
    // Play has 1.2.0; Apple is still reviewing it, or its listing has not answered.
    expect(appVersionService.evaluate('1.1.2', releaseConfig(), 'ios', 3, '1.1.2')).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('1.1.2', releaseConfig(), 'ios', 3, null)).toEqual({ status: 'supported' });
    const offer = appVersionService.evaluate('1.1.2', releaseConfig(), 'ios', 3, '1.2.0');
    expect(offer.status).toBe('update_available');
    expect(offer.release.version).toBe('1.2.0');
    expect(offer.release.releaseNotes).toEqual(['Faster feeds', 'Trim videos before posting']);
    // The notes of another version are not shown for this one.
    expect(appVersionService.evaluate('1.1.2', releaseConfig(), 'ios', 3, '1.1.9').release.releaseNotes).toEqual([]);
  });

  test('a minimum the store does not have yet blocks nobody', () => {
    const config = releaseConfig({ minimumVersion: '1.2.0' });
    expect(appVersionService.evaluate('1.1.2', config, 'ios', 3, '1.1.2')).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('1.1.2', config, 'ios', 3, null)).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('1.1.2', config, 'ios', 3, '1.2.0').status).toBe('update_required');
    expect(appVersionService.evaluate('1.1.2', config, 'android', 4).status).toBe('update_required');
    // Set too high by mistake: the newest release is still offered, and can wait.
    expect(appVersionService.evaluate('1.1.2', releaseConfig({ minimumVersion: '9.0.0' }), 'android', 4).status).toBe('update_available');
    expect(appVersionService.evaluate('1.2.0', releaseConfig({ minimumVersion: '9.0.0' }), 'android', 5)).toEqual({ status: 'supported' });
  });

  test('reads the version from the App Store listing', () => {
    expect(appVersionService.readAppStoreVersion({ resultCount: 1, results: [{ version: '1.3.5' }] })).toBe('1.3.5');
    for (const listing of [null, {}, { results: [] }, { results: [{ version: 'soon' }] }, { results: 'none' }]) expect(appVersionService.readAppStoreVersion(listing)).toBeNull();
  });

  test('reads the critical quick update only for this app version', () => {
    const config = { criticalOta: { runtimeVersion: '1.3.5', createdAtMs: 2000, reason: ' Messages were not being saved. ' } };
    expect(appVersionService.readCriticalOta(config, '1.3.5')).toEqual({ createdAtMs: 2000, reason: 'Messages were not being saved.' });
    expect(appVersionService.readCriticalOta(config, '1.3.4')).toBeNull();
    expect(appVersionService.readCriticalOta({ criticalOta: { runtimeVersion: '1.3.5', createdAtMs: 'now' } }, '1.3.5')).toBeNull();
    expect(appVersionService.readCriticalOta({ criticalOta: { runtimeVersion: '1.3.5', createdAtMs: 1 } }, '1.3.5').reason.length).toBeGreaterThan(10);
    expect(appVersionService.readCriticalOta({}, '1.3.5')).toBeNull();
  });

  test('malformed release fields are dropped, never trusted', () => {
    const offer = appVersionService.evaluate('1.1.2', releaseConfig({
      apkUrl: 'http://insecure.example.com/Ourlime.apk',
      apkSha256: 'not-a-hash',
      apkSizeBytes: -1,
      releaseNotes: 'not a list',
      releasedAt: 'yesterday',
      sideloadUpdates: false,
      otaAvailable: 'yes',
    }), 'android', 4);
    expect(offer.status).toBe('update_available');
    expect(offer.release.apkUrl).toBeNull();
    expect(offer.release.apkSha256).toBeNull();
    expect(offer.release.apkSizeBytes).toBeNull();
    expect(offer.release.releaseNotes).toEqual([]);
    expect(offer.release.releasedAtMs).toBeNull();
    expect(offer.release.sideloadUpdates).toBe(false);
    expect(offer.release.otaAvailable).toBe(false);
    for (const apkUrl of ['javascript:alert(1)', 'https://', 'file:///sdcard/a.apk', 7]) {
      expect(appVersionService.evaluate('1.1.2', releaseConfig({ apkUrl }), 'android', 4).release.apkUrl).toBeNull();
    }
  });

  test('a release with neither a valid version nor a versionCode is ignored', () => {
    expect(appVersionService.evaluate('1.1.2', { latestVersion: 'latest', latestVersionCode: 0 }, 'android', 4)).toEqual({ status: 'supported' });
    expect(appVersionService.evaluate('1.1.2', { latestVersionCode: 5.5 }, 'android', 4)).toEqual({ status: 'supported' });
  });

  test('update_required keeps its shape and carries the release when it is newer', () => {
    const blocked = appVersionService.evaluate('1.0.0', releaseConfig({ minimumVersion: '1.1.0', updateMessage: 'Update please.' }), 'android', 3);
    expect(blocked.status).toBe('update_required');
    expect(blocked.minimumVersion).toBe('1.1.0');
    expect(blocked.message).toBe('Update please.');
    expect(blocked.release.versionCode).toBe(5);
  });

  test('reads the announced quick update notes only for this app version', () => {
    const config = { latestOta: { runtimeVersion: '1.3.2', notes: ['Order requests', '  ', 'Fixes: Send button'] } };
    expect(appVersionService.readOtaNotes(config, '1.3.2')).toEqual(['Order requests', 'Fixes: Send button']);
    expect(appVersionService.readOtaNotes(config, '1.3.1')).toEqual([]);
    expect(appVersionService.readOtaNotes({ latestOta: { runtimeVersion: '1.3.2' } }, '1.3.2')).toEqual([]);
    expect(appVersionService.readOtaNotes(null, '1.3.2')).toEqual([]);
  });

  test('reads the installed versionCode from the native build', () => {
    expect(appVersionService.getInstalledBuild()).toEqual({ version: '1.0.0', versionCode: 4 });
  });
});
