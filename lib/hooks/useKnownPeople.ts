import { useMemo, useSyncExternalStore } from 'react';
import { projectMyWorkService } from '@/lib/services/ProjectMyWorkService';
import type { GroupChatPerson } from '@/lib/types/groupChat';

/** Everyone this person already works with in a project, by name. `leftOut`: user IDs that need no suggestion. */
export function useKnownPeople(leftOut: readonly string[]): GroupChatPerson[] {
  const { work } = useSyncExternalStore(projectMyWorkService.subscribe, projectMyWorkService.getState);
  const skipped = leftOut.join();
  return useMemo(() => {
    const seen = new Set(skipped.split(','));
    return (work?.projects ?? []).flatMap((project) => project.members).flatMap((member): GroupChatPerson[] => {
      if (member.pending || seen.has(member.userId)) return [];
      seen.add(member.userId);
      return [{ userId: member.userId, name: member.name, userName: member.userName, profileImage: member.profileImage }];
    }).sort((first, second) => first.name.localeCompare(second.name));
  }, [skipped, work]);
}
