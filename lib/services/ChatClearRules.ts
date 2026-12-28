import { Timestamp } from 'firebase/firestore';

/** How far ahead of this phone a message's time may be before it is taken as a wrong clock. */
const CLOCK_TOLERANCE_MS = 60_000;

/** The newest of the given times, or null when there are none. */
export function newestTime(times: Timestamp[]): Timestamp | null {
  return times.reduce<Timestamp | null>((newest, time) => (newest && newest.toMillis() >= time.toMillis() ? newest : time), null);
}

/** The later of two times. */
export function laterTime(first: Timestamp, second: unknown): Timestamp {
  return second instanceof Timestamp && second.toMillis() > first.toMillis() ? second : first;
}

/**
 * True when the member saw the message that was saved last, so they saw the whole chat. That message's own time can be
 * older than the newest one's: its sender's clock was behind, or its photo took long to upload.
 */
export function hasSeenWholeChat(seenUntil: Timestamp, lastMessageTime: unknown): boolean {
  return lastMessageTime instanceof Timestamp && lastMessageTime.toMillis() === seenUntil.toMillis();
}

/**
 * The time to save when a member deletes a chat: every message up to it is hidden.
 * It is the time of the newest message being deleted, not the phone's clock, so a message that arrives during the
 * delete (or while the phone's clock is ahead) stays visible. Rounded up to a whole millisecond because the app
 * compares whole milliseconds. A message dated far in the future can't hide the ones sent after the delete.
 */
export function chatClearTime(newestMessageTime: Timestamp | null, nowMillis: number): Timestamp | null {
  if (!newestMessageTime) return null;
  const roundedUp = Math.ceil(newestMessageTime.seconds * 1000 + newestMessageTime.nanoseconds / 1_000_000);
  return Timestamp.fromMillis(roundedUp > nowMillis + CLOCK_TOLERANCE_MS ? nowMillis : roundedUp);
}
