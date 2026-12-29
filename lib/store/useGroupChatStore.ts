import { create } from 'zustand';
import type { GroupChatSummary } from '@/lib/types/groupChat';
import { createIdleResource, type ResourceState } from '@/lib/types/resourceState';

type GroupChatStore = {
  /** The person's community chat rows, latest activity first. Written only by GroupChatResourceService. */
  rows: ResourceState<GroupChatSummary[]>;
  setRows: (rows: ResourceState<GroupChatSummary[]>) => void;
};

export const useGroupChatStore = create<GroupChatStore>((set) => ({
  rows: createIdleResource<GroupChatSummary[]>(),
  setRows: (rows) => set({ rows }),
}));
