import { describe, expect, test } from 'bun:test';

const {
  shareTemporaryFile, temporaryShareDirectory, TemporaryShareCleanup, TEMPORARY_SHARE_ERRORS, DEFERRED_SHARE_GRACE_MS, STALE_EXPORT_MS,
} = await import('./projectTemporaryShare.ts');

const START = Date.UTC(2026, 10, 27, 12, 0, 0);
const CACHE = 'file:///cache/';

/** A manual clock. */
function clock(start = START) {
  let value = start;
  return { now: () => value, advance: (ms) => { value += ms; } };
}

/** An in-memory file system and share sheet that records every call in order. */
function fakeDevice({ sharingAvailable = true, failWrite = false, failShare = false, failRemove = false, failList = false, onStep = () => {} } = {}) {
  const calls = [];
  const files = new Map();
  const directories = new Set();
  const device = {
    calls, files, directories,
    makeDirectory: async (uri) => { calls.push(['makeDirectory', uri]); onStep('makeDirectory'); directories.add(uri); },
    write: async (uri, contents) => { calls.push(['write', uri]); onStep('write'); if (failWrite) throw new Error('disk full'); files.set(uri, contents); },
    remove: async (uri) => {
      calls.push(['remove', uri]);
      if (device.failRemove) throw new Error('locked');
      directories.delete(uri);
      for (const key of [...files.keys()]) if (key.startsWith(uri)) files.delete(key);
    },
    list: async (uri) => {
      calls.push(['list', uri]);
      if (failList) throw new Error('no access');
      return [...directories].filter((entry) => entry.startsWith(uri)).map((entry) => entry.slice(uri.length).replace(/\/$/, '')).filter((name) => name && !name.includes('/'));
    },
    sharingAvailable: async () => { calls.push(['sharingAvailable']); onStep('sharingAvailable'); return sharingAvailable; },
    share: async (uri) => { calls.push(['share', uri]); onStep('share'); if (failShare) throw new Error('User did not share'); },
    failRemove,
  };
  return device;
}

const request = (overrides = {}) => ({
  cacheDirectory: CACHE, directoryId: 'abc123', fileName: 'garden_report.csv', contents: '"a"', mimeType: 'text/csv',
  UTI: 'public.comma-separated-values-text', dialogTitle: 'Export', canShare: () => true, ...overrides,
});
const leftovers = (device) => device.files.size + device.directories.size;
const names = (device) => device.calls.map(([name]) => name);
const folder = (id = 'abc123', at = START) => temporaryShareDirectory(CACHE, id, at);
const silenced = async (run) => {
  const original = console.error;
  const logged = [];
  console.error = (...parts) => { logged.push(parts.map(String).join(' ')); };
  try { await run(); } finally { console.error = original; }
  return logged;
};

describe('shareTemporaryFile (iOS and immediate cleanup)', () => {
  test('shares from a private dated folder, then removes it straight away', async () => {
    const device = fakeDevice();
    const time = clock();
    expect(await shareTemporaryFile(device, request(), undefined, time.now)).toBe('shared');
    expect(names(device)).toEqual(['makeDirectory', 'write', 'sharingAvailable', 'share', 'remove']);
    expect(device.calls[3][1]).toBe(`file:///cache/export-${START}-abc123/garden_report.csv`);
    expect(leftovers(device)).toBe(0);
  });

  test('iOS (no deferCleanup) removes immediately even with a cleanup instance', async () => {
    const device = fakeDevice();
    const time = clock();
    const cleanup = new TemporaryShareCleanup(device, time.now);
    expect(await shareTemporaryFile(device, request(), cleanup, time.now)).toBe('shared');
    expect(names(device).at(-1)).toBe('remove');
    expect(cleanup.pendingDirectories()).toEqual([]);
    expect(leftovers(device)).toBe(0);
  });

  test('already canceled: touches nothing and never opens the share sheet', async () => {
    const device = fakeDevice();
    expect(await shareTemporaryFile(device, request({ canShare: () => false }))).toBe('canceled');
    expect(device.calls).toEqual([]);
  });

  for (const step of ['makeDirectory', 'write', 'sharingAvailable']) {
    test(`canceled during ${step}: the share sheet never opens and the folder is removed, also on Android`, async () => {
      let allowed = true;
      const device = fakeDevice({ onStep: (name) => { if (name === step) allowed = false; } });
      const cleanup = new TemporaryShareCleanup(device);
      expect(await shareTemporaryFile(device, request({ canShare: () => allowed, deferCleanup: true }), cleanup)).toBe('canceled');
      expect(names(device)).not.toContain('share');
      expect(names(device).at(-1)).toBe('remove');
      expect(cleanup.pendingDirectories()).toEqual([]);
      expect(leftovers(device)).toBe(0);
    });
  }

  test('a write failure or a share failure still removes the folder at once and reports the error, also on Android', async () => {
    const writing = fakeDevice({ failWrite: true });
    await expect(shareTemporaryFile(writing, request({ deferCleanup: true }), new TemporaryShareCleanup(writing))).rejects.toThrow('disk full');
    expect(names(writing)).not.toContain('share');
    expect(leftovers(writing)).toBe(0);
    const sharing = fakeDevice({ failShare: true });
    const cleanup = new TemporaryShareCleanup(sharing);
    await expect(shareTemporaryFile(sharing, request({ deferCleanup: true }), cleanup)).rejects.toThrow('User did not share');
    expect(names(sharing).at(-1)).toBe('remove');
    expect(cleanup.pendingDirectories()).toEqual([]);
    expect(leftovers(sharing)).toBe(0);
  });

  test('no share sheet on the device: error, nothing left behind, also on Android', async () => {
    const device = fakeDevice({ sharingAvailable: false });
    await expect(shareTemporaryFile(device, request({ deferCleanup: true }), new TemporaryShareCleanup(device))).rejects.toThrow(TEMPORARY_SHARE_ERRORS.noSharing);
    expect(names(device)).not.toContain('share');
    expect(leftovers(device)).toBe(0);
  });

  test('no cache folder: refuses before writing anything', async () => {
    const device = fakeDevice();
    await expect(shareTemporaryFile(device, request({ cacheDirectory: null }))).rejects.toThrow(TEMPORARY_SHARE_ERRORS.noStorage);
    expect(device.calls).toEqual([]);
  });

  test('a cleanup failure is logged, not thrown over the share result', async () => {
    const device = fakeDevice({ failRemove: true });
    let outcome = '';
    const logged = await silenced(async () => { outcome = await shareTemporaryFile(device, request()); });
    expect(outcome).toBe('shared');
    expect(logged.some((line) => line.startsWith('[shareTemporaryFile] Error:'))).toBe(true);
  });

  test('deferCleanup without a cleanup instance never leaves a folder behind', async () => {
    const device = fakeDevice();
    expect(await shareTemporaryFile(device, request({ deferCleanup: true }))).toBe('shared');
    expect(names(device).at(-1)).toBe('remove');
    expect(leftovers(device)).toBe(0);
  });

  test('folder and file names cannot escape the cache folder', () => {
    expect(temporaryShareDirectory('file:///cache', '../../etc', START)).toBe(`file:///cache/export-${START}-______etc/`);
  });

  test('file names with path separators stay inside the private folder', async () => {
    const device = fakeDevice();
    await shareTemporaryFile(device, request({ fileName: '../x/y.csv' }), undefined, () => START);
    expect(device.calls[1][1]).toBe(`file:///cache/export-${START}-abc123/.._x_y.csv`);
  });
});

describe('Android: cleanup deferred after a share', () => {
  test('a completed share keeps the folder and records it', async () => {
    const device = fakeDevice();
    const time = clock();
    const cleanup = new TemporaryShareCleanup(device, time.now);
    expect(await shareTemporaryFile(device, request({ deferCleanup: true }), cleanup, time.now)).toBe('shared');
    expect(names(device)).not.toContain('remove');
    expect(cleanup.pendingDirectories()).toEqual([folder()]);
    expect(device.files.has(`${folder()}garden_report.csv`)).toBe(true);
  });

  test('foreground inside the grace period keeps it; after the grace period removes it', async () => {
    const device = fakeDevice();
    const time = clock();
    const cleanup = new TemporaryShareCleanup(device, time.now);
    await shareTemporaryFile(device, request({ deferCleanup: true }), cleanup, time.now);
    time.advance(DEFERRED_SHARE_GRACE_MS - 1);
    await cleanup.onForeground(CACHE);
    expect(device.directories.has(folder())).toBe(true);
    time.advance(1);
    await cleanup.onForeground(CACHE);
    expect(leftovers(device)).toBe(0);
    expect(cleanup.pendingDirectories()).toEqual([]);
  });

  test('the next export removes an earlier shared folder once its grace period has passed', async () => {
    const device = fakeDevice();
    const time = clock();
    const cleanup = new TemporaryShareCleanup(device, time.now);
    await shareTemporaryFile(device, request({ deferCleanup: true }), cleanup, time.now);
    time.advance(DEFERRED_SHARE_GRACE_MS);
    await shareTemporaryFile(device, request({ deferCleanup: true, directoryId: 'second' }), cleanup, time.now);
    expect(device.directories.has(folder())).toBe(false);
    const second = folder('second', START + DEFERRED_SHARE_GRACE_MS);
    // The earlier folder goes before the new export writes anything.
    expect(device.calls.findIndex(([name, uri]) => name === 'remove' && uri === folder())).toBeLessThan(device.calls.findIndex(([name, uri]) => name === 'makeDirectory' && uri === second));
    expect(cleanup.pendingDirectories()).toEqual([folder('second', START + DEFERRED_SHARE_GRACE_MS)]);
  });

  test('the next export inside the grace period leaves the earlier folder for later', async () => {
    const device = fakeDevice();
    const time = clock();
    const cleanup = new TemporaryShareCleanup(device, time.now);
    await shareTemporaryFile(device, request({ deferCleanup: true }), cleanup, time.now);
    time.advance(1000);
    await shareTemporaryFile(device, request({ deferCleanup: true, directoryId: 'second' }), cleanup, time.now);
    expect(device.directories.has(folder())).toBe(true);
    expect(cleanup.pendingDirectories().length).toBe(2);
  });

  test('a failed deferred removal stays recorded and is retried on the next foreground', async () => {
    const device = fakeDevice();
    const time = clock();
    const cleanup = new TemporaryShareCleanup(device, time.now);
    await shareTemporaryFile(device, request({ deferCleanup: true }), cleanup, time.now);
    time.advance(DEFERRED_SHARE_GRACE_MS);
    device.failRemove = true;
    const logged = await silenced(() => cleanup.cleanDeferred());
    expect(logged.some((line) => line.startsWith('[TemporaryShareCleanup.cleanDeferred] Error:'))).toBe(true);
    expect(cleanup.pendingDirectories()).toEqual([folder()]);
    device.failRemove = false;
    await cleanup.onForeground(CACHE);
    expect(leftovers(device)).toBe(0);
  });
});

describe('startup and foreground sweep', () => {
  const seedFolders = (device, entries) => { for (const entry of entries) device.directories.add(`${CACHE}${entry}/`); };

  test('removes export folders older than the threshold (app closed before cleanup), keeps newer ones and other files', async () => {
    const device = fakeDevice();
    const time = clock(START + STALE_EXPORT_MS + 5000);
    seedFolders(device, [
      `export-${START}-old`, // exactly threshold + 5 s old
      `export-${START + 5000}-edge`, // exactly the threshold: removed
      `export-${START + 5001}-young`, // just under: kept
      'export-legacyid', // the older undated form: always stale
      'chat-123-file', 'quote-file-1-abc', 'export', // not ours
    ]);
    await new TemporaryShareCleanup(device, time.now).sweep(CACHE);
    expect([...device.directories].sort()).toEqual([`${CACHE}chat-123-file/`, `${CACHE}export/`, `${CACHE}export-${START + 5001}-young/`, `${CACHE}quote-file-1-abc/`].sort());
  });

  test('a folder dated far in the future (clock moved back) is treated as stale; slight skew is kept', async () => {
    const device = fakeDevice();
    const time = clock();
    seedFolders(device, [`export-${START + 25 * 60 * 60 * 1000}-future`, `export-${START + 60 * 1000}-skew`]);
    await new TemporaryShareCleanup(device, time.now).sweep(CACHE);
    expect([...device.directories]).toEqual([`${CACHE}export-${START + 60 * 1000}-skew/`]);
  });

  test('a recorded folder still in its grace period is never swept, even if its name looks old', async () => {
    const device = fakeDevice();
    const time = clock(START + STALE_EXPORT_MS * 2);
    const cleanup = new TemporaryShareCleanup(device, time.now);
    const directory = folder('slow', START);
    device.directories.add(directory);
    cleanup.defer(directory);
    await cleanup.sweep(CACHE);
    expect(device.directories.has(directory)).toBe(true);
    time.advance(DEFERRED_SHARE_GRACE_MS);
    await cleanup.sweep(CACHE);
    expect(device.directories.has(directory)).toBe(false);
    expect(cleanup.pendingDirectories()).toEqual([]);
  });

  test('every folder is eventually removed: a share, an app restart (new instance), then the startup sweep', async () => {
    const device = fakeDevice();
    const time = clock();
    await shareTemporaryFile(device, request({ deferCleanup: true }), new TemporaryShareCleanup(device, time.now), time.now);
    expect(leftovers(device)).toBeGreaterThan(0);
    const afterRestart = new TemporaryShareCleanup(device, time.now);
    time.advance(60 * 1000);
    await afterRestart.onForeground(CACHE);
    expect(device.directories.has(folder())).toBe(true);
    time.advance(STALE_EXPORT_MS);
    await afterRestart.onForeground(CACHE);
    expect(leftovers(device)).toBe(0);
  });

  test('no cache folder or an unreadable one: nothing happens and nothing throws', async () => {
    const device = fakeDevice({ failList: true });
    await new TemporaryShareCleanup(device).sweep(null);
    expect(device.calls).toEqual([]);
    const logged = await silenced(() => new TemporaryShareCleanup(device).sweep(CACHE));
    expect(logged.some((line) => line.startsWith('[TemporaryShareCleanup.sweep] Error:'))).toBe(true);
  });

  test('a removal failure during the sweep is logged and the sweep continues', async () => {
    const device = fakeDevice();
    const time = clock(START + STALE_EXPORT_MS);
    seedFolders(device, [`export-${START}-a`, `export-${START}-b`]);
    let first = true;
    const flaky = { ...device, remove: async (uri) => { if (first) { first = false; throw new Error('locked'); } await device.remove(uri); } };
    const logged = await silenced(() => new TemporaryShareCleanup(flaky, time.now).sweep(CACHE));
    expect(logged.length).toBe(1);
    expect(device.directories.size).toBe(1);
  });
});
