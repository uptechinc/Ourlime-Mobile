import type { GroupCall, GroupCallParticipant } from '@/lib/types/groupChat';
import type { GroupCallPerson, GroupCallSnapshot, PictureSize, SpeakingLevel } from '@/lib/types/groupCall';

/** With more people than this, everyone's picture comes in its small size. */
export const SHARP_PEOPLE = 4;
/** Loudness (0 to 255) from which someone counts as speaking. */
const SPEAKING_VOLUME = 15;

/** Me first, then in the order people joined. */
export function orderPeople(call: Pick<GroupCall, 'participants'> | null, viewerId: string): GroupCallParticipant[] {
  return Object.values(call?.participants ?? {}).sort((first, second) => (
    Number(second.userId === viewerId) - Number(first.userId === viewerId) || first.joinedAt - second.joinedAt || first.userId.localeCompare(second.userId)
  ));
}

/** Columns of the grid, so the boxes stay close to square on an upright phone and on its side. */
export function gridColumns(count: number, isTall: boolean): number {
  if (isTall) return count <= 2 ? 1 : count <= 8 ? 2 : 3;
  if (count <= 1) return 1;
  if (count <= 4) return 2;
  return count <= 9 ? 3 : 4;
}

/** Height of a box: the rows fill the screen, and scroll once they would get lower than `lowest`. */
export function tileHeight(count: number, columns: number, height: number, gap: number, lowest: number): number {
  const rows = Math.max(1, Math.ceil(count / columns));
  return Math.max(lowest, Math.floor((height - gap * (rows - 1)) / rows));
}

/** Whether the server's list still has me on this device. If not, a heartbeat tells what happened. */
export function isStillIn(call: GroupCall | null, callId: string, viewerId: string, sessionId: string): boolean {
  return call?.callId === callId && call.participants[viewerId]?.sessionId === sessionId;
}

/** The uids that are loud enough to count as speaking. */
export const speakingUids = (levels: readonly SpeakingLevel[]): number[] => levels.filter(({ volume }) => volume >= SPEAKING_VOLUME).map(({ uid }) => uid);

export const isSameSet = (known: ReadonlySet<number>, next: readonly number[]): boolean => known.size === next.length && next.every((uid) => known.has(uid));

/** The picture to fetch of someone: only while their box is on the screen, and small when many people are in the call. */
export function pictureSize(isOnScreen: boolean, people: number): PictureSize {
  if (!isOnScreen) return 'none';
  return people > SHARP_PEOPLE ? 'small' : 'sharp';
}

export type ChannelState = {
  /** Uids in the channel, without me. */
  present: ReadonlySet<number>;
  withSound: ReadonlySet<number>;
  withPicture: ReadonlySet<number>;
  speaking: ReadonlySet<number>;
  isMeSpeaking: boolean;
  isMeMuted: boolean;
  isMyCameraOn: boolean;
};

/** Everyone the server has in the call, with what is known of them in the channel. */
export function peopleOf(call: Pick<GroupCall, 'participants'> | null, viewerId: string, channel: ChannelState): GroupCallPerson[] {
  return orderPeople(call, viewerId).map(({ userId, name, profileImage, uid }) => {
    if (userId === viewerId) {
      return { userId, name, profileImage, uid, isMe: true, isConnected: true, isMuted: channel.isMeMuted, isSpeaking: !channel.isMeMuted && channel.isMeSpeaking, hasVideo: channel.isMyCameraOn };
    }
    const isConnected = channel.present.has(uid);
    const isMuted = !isConnected || !channel.withSound.has(uid);
    return { userId, name, profileImage, uid, isMe: false, isConnected, isMuted, isSpeaking: !isMuted && channel.speaking.has(uid), hasVideo: isConnected && channel.withPicture.has(uid) };
  });
}

const field = (error: unknown, name: 'code' | 'message'): string => {
  if (typeof error !== 'object' || error === null) return '';
  const value = (error as { code?: unknown; message?: unknown })[name];
  return typeof value === 'string' ? value : '';
};

const OFFLINE_MESSAGE = 'The call could not be opened. Check your connection and try again.';

/**
 * What a failed request means. isRefused: the server said no, so this phone is not in the call. isFinal: asking again
 * will not help either.
 */
export function readCallError(error: unknown): { message: string; isRefused: boolean; isFinal: boolean } {
  const code = field(error, 'code').replace(/^functions\//, '');
  const message = field(error, 'message');
  // Without an answer the library puts its bare code ("internal", "deadline-exceeded") where the server's sentence would be.
  if (!message || /^[a-z_-]+$/i.test(message) || !field(error, 'code').startsWith('functions/')) return { message: OFFLINE_MESSAGE, isRefused: false, isFinal: false };
  const isFinal = /^(permission-denied|not-found|failed-precondition|invalid-argument)$/.test(code);
  const isRefused = isFinal || /^(resource-exhausted|unauthenticated|unavailable)$/.test(code);
  return { message: isRefused ? message : OFFLINE_MESSAGE, isRefused, isFinal };
}

/** The line under the group's name. */
export function callStatus({ phase, people }: Pick<GroupCallSnapshot, 'phase' | 'people'>): string {
  if (phase === 'failed') return 'Not connected';
  if (phase === 'connecting') return 'Connecting…';
  if (phase === 'reconnecting') return 'Reconnecting…';
  return people.length > 1 ? `${people.length} people` : 'Waiting for others to join';
}

export const callKind = (isVideo: boolean): string => (isVideo ? 'video call' : 'voice call');
