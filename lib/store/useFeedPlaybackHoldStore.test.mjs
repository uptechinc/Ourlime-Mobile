import { expect, test } from 'bun:test';
const { useFeedPlaybackHoldStore } = await import('./useFeedPlaybackHoldStore.ts');

test('the feed stays held until every holder has let go, once each', () => {
  const { hold } = useFeedPlaybackHoldStore.getState();
  const holders = () => useFeedPlaybackHoldStore.getState().holders;
  const releaseComposer = hold();
  const releaseViewer = hold();
  expect(holders()).toBe(2);
  releaseViewer();
  releaseViewer();
  expect(holders()).toBe(1);
  releaseComposer();
  expect(holders()).toBe(0);
});
