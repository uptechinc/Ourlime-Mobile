/**
 * Saves an on/off choice per key, one request at a time. Taps made while a request is running are not lost:
 * the last choice is saved when that request ends.
 */
export class LatestChoiceSaver {
  private readonly wanted = new Map<string, boolean>();
  private readonly running = new Set<string>();

  constructor(private readonly save: (key: string, value: boolean) => Promise<void>) {}

  /**
   * `saved` is the stored value before this tap. Resolves to the value stored at the end and the error that stopped
   * the saving, or to null when a request that is already running takes this choice along.
   */
  public async choose(key: string, value: boolean, saved: boolean): Promise<{ stored: boolean; error: unknown } | null> {
    this.wanted.set(key, value);
    if (this.running.has(key)) return null;
    this.running.add(key);
    let stored = saved;
    try {
      for (let next = value; next !== stored; next = this.wanted.get(key) ?? stored) {
        await this.save(key, next);
        stored = next;
      }
      return { stored, error: null };
    } catch (error: unknown) {
      return { stored, error };
    } finally {
      this.running.delete(key);
      this.wanted.delete(key);
    }
  }
}
