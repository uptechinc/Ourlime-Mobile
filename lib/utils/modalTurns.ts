/** Remembers until when a closing Modal is still on the screen (see useModalTurn). */
export class ModalTurns {
  private busyUntilMs = 0;

  public closed(nowMs: number, closeMs: number): void {
    this.busyUntilMs = Math.max(this.busyUntilMs, nowMs + closeMs);
  }

  /** How long a Modal that wants to open now has to wait. */
  public waitMs(nowMs: number): number {
    return Math.max(0, this.busyUntilMs - nowMs);
  }
}

export const modalTurns = new ModalTurns();
