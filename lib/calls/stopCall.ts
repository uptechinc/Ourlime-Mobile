/** How long to wait before each further try. The server ends a call nobody answers by itself soon after. */
export const STOP_CALL_DELAYS_MS: readonly number[] = [1_000, 3_000, 7_000];

type StopCallSteps = {
  askServer: () => Promise<unknown>;
  /** Writes the end of the call itself, where the rules allow it (a call that still rings). */
  writeDirectly?: () => Promise<unknown>;
  wait?: (milliseconds: number) => Promise<void>;
};

const defaultWait = (milliseconds: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, milliseconds); });

/** Goes on stopping a call after the first request failed, so it does not keep ringing on the other phone. Never throws. */
export async function keepStoppingCall({ askServer, writeDirectly, wait = defaultWait }: StopCallSteps): Promise<boolean> {
  let isStopped = false;
  // Not awaited: without a connection this write waits for one, and the tries below go on meanwhile.
  void writeDirectly?.().then(() => { isStopped = true; }, () => undefined);
  for (const delay of STOP_CALL_DELAYS_MS) {
    await wait(delay);
    if (isStopped) return true;
    try {
      await askServer();
      return true;
    } catch {
      // The next try follows.
    }
  }
  return isStopped;
}
