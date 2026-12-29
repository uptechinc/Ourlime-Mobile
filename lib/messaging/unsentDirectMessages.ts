import { Timestamp } from 'firebase/firestore';
import type { FullMessage, OutgoingContent } from '@/lib/messaging/MessagingService';
import type { UnsentEntry } from '@/lib/services/UnsentMessageStore';

export type UnsentDirectMessage = UnsentEntry<FullMessage, OutgoingContent>;

/** A stored time read back from the phone is a plain { seconds, nanoseconds }. */
const reviveTime = (value: { seconds: number; nanoseconds: number }): Timestamp => new Timestamp(value.seconds, value.nanoseconds);

/** An unsent message as saved on the phone, with its times working again. Null when they are not there. */
export function reviveUnsentDirect(saved: UnsentDirectMessage): UnsentDirectMessage | null {
  try {
    const revive = <TValue extends Pick<OutgoingContent, 'replyTo'>>(value: TValue): TValue => (
      value.replyTo ? { ...value, replyTo: { ...value.replyTo, originalTimestamp: reviveTime(value.replyTo.originalTimestamp) } } : value
    );
    return { ...saved, content: revive(saved.content), message: { ...revive(saved.message), timestamp: reviveTime(saved.message.timestamp) } };
  } catch {
    return null;
  }
}

/** The unsent ones that did arrive: their answer was lost. */
export function arrivedDirectIds(unsent: readonly UnsentDirectMessage[], loaded: readonly FullMessage[]): string[] {
  const saved = new Set(loaded.filter((message) => !message.localState).map((message) => message.id));
  return unsent.map(({ message }) => message.id).filter((id) => saved.has(id));
}

/** The loaded messages, oldest first, with the unsent ones between them. The same list when there are none to add. */
export function withUnsentDirect(loaded: FullMessage[], unsent: readonly UnsentDirectMessage[], hasOlder: boolean): FullMessage[] {
  // One from before the loaded part waits until that part is loaded.
  const from = hasOlder && loaded.length > 0 ? loaded[0].timestamp.toMillis() : 0;
  const arrived = new Set(arrivedDirectIds(unsent, loaded));
  const shown = unsent.map(({ message }) => message).filter((message) => !arrived.has(message.id) && message.timestamp.toMillis() >= from);
  if (shown.length === 0) return loaded;
  const shownIds = new Set<string | undefined>(shown.map((message) => message.id));
  return [...loaded.filter((message) => !shownIds.has(message.id)), ...shown].sort((first, second) => first.timestamp.toMillis() - second.timestamp.toMillis());
}
