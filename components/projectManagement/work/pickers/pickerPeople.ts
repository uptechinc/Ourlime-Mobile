import type { TeamMember } from '@/lib/types/project';
import type { WorkPerson } from '@/lib/types/projectWork';

export type PickerPerson = { id: string; name: string; userName: string; avatar: string; pending: boolean };

/** A project's people for PeopleSheet. An invitation that ran out cannot be given work, so it is left out. */
export function peopleOfTeam(members: readonly TeamMember[]): PickerPerson[] {
  return members.filter((member) => !member.inviteExpired).map((member) => ({
    id: member.id, name: member.name, userName: member.userName ?? '', avatar: member.avatar, pending: member.isOwner !== true && member.membershipStatus === 'pending',
  }));
}

/** The people of a project from My work (WorkProject.members). */
export function peopleOfWork(people: readonly WorkPerson[]): PickerPerson[] {
  return people.map((person) => ({ id: person.userId, name: person.name, userName: person.userName, avatar: person.profileImage, pending: person.pending }));
}

/** Me first, then joined people by name, then invited ones. */
export function sortPeople(people: readonly PickerPerson[], currentUserId: string): PickerPerson[] {
  const rank = (person: PickerPerson): number => (person.id === currentUserId ? 0 : person.pending ? 2 : 1);
  return [...people].sort((first, second) => rank(first) - rank(second) || first.name.localeCompare(second.name));
}

export function matchPeople(people: readonly PickerPerson[], text: string, currentUserId: string): PickerPerson[] {
  const query = text.trim().toLowerCase().replace(/^@/, '');
  if (!query) return [...people];
  return people.filter((person) => person.name.toLowerCase().includes(query) || person.userName.toLowerCase().includes(query) || (person.id === currentUserId && 'me'.startsWith(query)));
}

/** "Me", "Ana", "Me and Ana", "Ana and 2 more". */
export function peopleLabel(ids: readonly string[], nameOf: (id: string) => string, currentUserId: string): string {
  const names = [...ids].sort((first, second) => Number(second === currentUserId) - Number(first === currentUserId)).map((id) => (id === currentUserId ? 'Me' : nameOf(id)));
  if (names.length <= 2) return names.join(' and ');
  return `${names[0]} and ${names.length - 1} more`;
}
