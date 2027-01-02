import type { CallParticipant, CallSession, CallType } from '@/lib/types/call';

/** The server gives a call its id; until then the call screen shows this one. */
const PLACING_ID = '';

/** What the call screen shows from the tap until the server has made the call. */
export function createPlacingSession(callerId: string, callee: CallParticipant, type: CallType): CallSession {
  const now = Date.now();
  return {
    id: PLACING_ID, channelName: '', caller: { userId: callerId, displayName: '', userName: '' }, callee, type, state: 'ringing',
    endReason: null, answeredByDeviceId: null, createdAtMs: now, expiresAtMs: now, answeredAtMs: null, endedAtMs: null,
  };
}

export const isPlacingCall = (session: Pick<CallSession, 'id'>): boolean => session.id === PLACING_ID;
