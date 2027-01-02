import { describe, expect, test } from 'bun:test';
import { keepStoppingCall, STOP_CALL_DELAYS_MS } from './stopCall.ts';

const wait = async () => {};
const refuse = async () => { throw new Error('offline'); };

describe('keepStoppingCall', () => {
  test('asks the server again until it answers', async () => {
    let asked = 0;
    const askServer = async () => { asked += 1; if (asked < 3) throw new Error('offline'); };
    expect(await keepStoppingCall({ askServer, wait })).toBe(true);
    expect(asked).toBe(3);
  });

  test('stops asking once the direct write went through', async () => {
    let asked = 0;
    expect(await keepStoppingCall({ askServer: async () => { asked += 1; }, writeDirectly: async () => {}, wait })).toBe(true);
    expect(asked).toBe(0);
  });

  test('gives up quietly after the last try, also when the direct write never settles', async () => {
    const waited = [];
    const result = await keepStoppingCall({ askServer: refuse, writeDirectly: () => new Promise(() => {}), wait: async (ms) => { waited.push(ms); } });
    expect(result).toBe(false);
    expect(waited).toEqual([...STOP_CALL_DELAYS_MS]);
  });

  test('a refused direct write does not end the tries', async () => {
    expect(await keepStoppingCall({ askServer: async () => {}, writeDirectly: refuse, wait })).toBe(true);
  });
});
