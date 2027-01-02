import { describe, expect, test } from 'bun:test';
const { LatestChoiceSaver } = await import('./latestChoice.ts');

describe('LatestChoiceSaver', () => {
  test('saves one choice', async () => {
    const saves = [];
    const saver = new LatestChoiceSaver(async (key, value) => { saves.push([key, value]); });
    expect(await saver.choose('a', true, false)).toEqual({ stored: true, error: null });
    expect(saves).toEqual([['a', true]]);
  });

  test('a tap during a request is saved afterwards, one request at a time', async () => {
    const saves = [];
    const releases = [];
    const saver = new LatestChoiceSaver((key, value) => {
      saves.push(value);
      return new Promise((resolve) => { releases.push(resolve); });
    });
    const first = saver.choose('a', true, false);
    expect(await saver.choose('a', false, true)).toBeNull();
    expect(saves).toEqual([true]);
    releases[0]();
    await Promise.resolve();
    await Promise.resolve();
    expect(saves).toEqual([true, false]);
    releases[1]();
    expect(await first).toEqual({ stored: false, error: null });
  });

  test('a failure reports the value that is still stored and allows a new try', async () => {
    let shouldFail = true;
    const failure = new Error('offline');
    const saver = new LatestChoiceSaver(async () => { if (shouldFail) throw failure; });
    expect(await saver.choose('a', true, false)).toEqual({ stored: false, error: failure });
    shouldFail = false;
    expect(await saver.choose('a', true, false)).toEqual({ stored: true, error: null });
  });
});
