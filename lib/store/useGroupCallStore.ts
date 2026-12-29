import { create } from 'zustand';
import { CALL_START } from '@/lib/calls/GroupCallSession';
import type { GroupCallRequest, GroupCallSnapshot } from '@/lib/types/groupCall';

type GroupCallStoreState = {
  /** The group call this phone is in, or entering. Written only by GroupCallService. */
  call: GroupCallRequest | null;
  snapshot: GroupCallSnapshot;
  isMinimized: boolean;
};

export const useGroupCallStore = create<GroupCallStoreState>(() => ({ call: null, snapshot: CALL_START, isMinimized: false }));
