import type { GroupChatHome, GroupChatPerson, GroupChatRole } from '@/lib/types/groupChat';

/** What a Community's owner and admins mean for a group: they are admins of every group they are in. */

type StaffOfHome = Pick<GroupChatHome, 'communityOwnerId' | 'communityAdminIds'>;

/** Null for everyone else, and where an older server does not say who they are. */
export function communityStaffRole(userId: string, home: StaffOfHome | null): 'owner' | 'admin' | null {
  if (!home) return null;
  if (home.communityOwnerId && home.communityOwnerId === userId) return 'owner';
  return home.communityAdminIds?.includes(userId) ? 'admin' : null;
}

/** "Community owner", "Community admin", "Admin", or '' for a plain member. */
export function memberRoleLabel(userId: string, role: GroupChatRole, home: StaffOfHome | null): string {
  const staffRole = communityStaffRole(userId, home);
  if (staffRole) return staffRole === 'owner' ? 'Community owner' : 'Community admin';
  return role === 'admin' ? 'Admin' : '';
}

/** The server never removes the owner, and lets only those who manage the Community remove its admins. */
export function canRemoveMember(userId: string, home: (StaffOfHome & Pick<GroupChatHome, 'canManage'>) | null): boolean {
  const staffRole = communityStaffRole(userId, home);
  return staffRole === null || (staffRole === 'admin' && home?.canManage === true);
}

/** Who the viewer can take out of the group. */
export function removablePeople<TPerson extends GroupChatPerson>(members: readonly TPerson[], viewerId: string, home: (StaffOfHome & Pick<GroupChatHome, 'canManage'>) | null): TPerson[] {
  return members.filter((member) => member.userId !== viewerId && canRemoveMember(member.userId, home));
}
