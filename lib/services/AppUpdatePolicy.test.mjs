import { describe, expect, test } from 'bun:test';
import { createRequire } from 'node:module';

const { appUpdatePolicy } = await import('./AppUpdatePolicy.ts');
const { findProblems } = createRequire(import.meta.url)('../../scripts/set-critical-update.cjs');

describe('AppUpdatePolicy', () => {
  const criticalOta = { createdAtMs: 2000, reason: 'Messages were not being saved.' };
  const isBlocking = (overrides) => appUpdatePolicy.isBlocking({ status: 'available', source: 'ota', criticalOta: null, runningCreatedAtMs: 1000, ...overrides });

  test('an ordinary update never blocks, at any step', () => {
    for (const status of ['available', 'downloading', 'verifying', 'ready_to_restart', 'ready_to_install', 'installing', 'error', 'up_to_date']) {
      for (const source of ['ota', 'apk', null]) expect(isBlocking({ status, source })).toBe(false);
    }
  });

  test('a critical quick update blocks older bundles only', () => {
    expect(isBlocking({ criticalOta })).toBe(true);
    expect(isBlocking({ criticalOta, runningCreatedAtMs: null })).toBe(true);
    expect(isBlocking({ criticalOta, runningCreatedAtMs: 2000 })).toBe(false);
    expect(isBlocking({ criticalOta, runningCreatedAtMs: 3000 })).toBe(false);
  });

  test('a critical update that cannot be installed now never locks anyone in', () => {
    for (const status of ['error', 'up_to_date', 'idle', 'checking']) expect(isBlocking({ criticalOta, status })).toBe(false);
    expect(isBlocking({ criticalOta, source: null })).toBe(false);
  });
});

describe('set-critical-update', () => {
  const input = { minimumVersion: '1.4.0', reason: 'Older versions can no longer save messages.', playVersion: '1.4.0', appStoreVersion: '1.4.0' };

  test('accepts a version both stores have, with a reason', () => {
    expect(findProblems(input)).toEqual([]);
    expect(findProblems({ ...input, playVersion: '1.10.0' })).toEqual([]);
  });

  test('refuses a version a store does not have, or an unknown one', () => {
    expect(findProblems({ ...input, appStoreVersion: '1.3.9' })[0]).toContain('The App Store has 1.3.9');
    expect(findProblems({ ...input, playVersion: '1.3.9' })[0]).toContain('Google Play has 1.3.9');
    expect(findProblems({ ...input, appStoreVersion: null })).toHaveLength(1);
  });

  test('refuses a missing reason or version', () => {
    expect(findProblems({ ...input, reason: '' })).toHaveLength(1);
    expect(findProblems({ ...input, minimumVersion: 'next' })).toHaveLength(1);
  });
});
