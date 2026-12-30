import { describe, expect, test } from 'bun:test';
import { canRemoveMember, communityStaffRole, memberRoleLabel, removablePeople } from './groupMembers';
import { describeKept, everyoneNow } from './groupChatText';

const home = (changes = {}) => ({ communityOwnerId: 'olga', communityAdminIds: ['adam'], canManage: false, ...changes });
const person = (userId) => ({ userId, name: userId, userName: userId, profileImage: '' });

describe('group members', () => {
  test('labels the Community owner and admins, and keeps Admin for the group\'s own', () => {
    expect(memberRoleLabel('olga', 'admin', home())).toBe('Community owner');
    expect(memberRoleLabel('adam', 'admin', home())).toBe('Community admin');
    expect(memberRoleLabel('gina', 'admin', home())).toBe('Admin');
    expect(memberRoleLabel('mia', 'member', home())).toBe('');
  });

  test('an older server or a group outside a Community works as before', () => {
    expect(communityStaffRole('adam', { canManage: true })).toBeNull();
    expect(communityStaffRole('', { communityOwnerId: '', canManage: true })).toBeNull();
    expect(memberRoleLabel('adam', 'admin', null)).toBe('Admin');
    expect(canRemoveMember('adam', null)).toBe(true);
  });

  test('the owner always stays; a Community admin only goes when the viewer manages the Community', () => {
    const members = ['me', 'olga', 'adam', 'mia'].map(person);
    expect(removablePeople(members, 'me', home()).map((member) => member.userId)).toEqual(['mia']);
    expect(removablePeople(members, 'me', home({ canManage: true })).map((member) => member.userId)).toEqual(['adam', 'mia']);
  });
});

describe('group wording', () => {
  test('says how many people "Everyone" is, when that is known', () => {
    expect(everyoneNow(12)).toBe('All 12 people are added now, and anyone who joins later');
    expect(everyoneNow(undefined)).toBe('Everyone is added now, and anyone who joins later');
    expect(everyoneNow(1)).toBe('Everyone is added now, and anyone who joins later');
  });

  test('names who had to stay', () => {
    const nameOf = (userId) => (userId === 'gone' ? '' : userId);
    expect(describeKept([], nameOf)).toBeNull();
    expect(describeKept(['adam'], nameOf)).toBe('1 person had to stay: adam.');
    expect(describeKept(['a', 'b', 'c', 'd'], nameOf)).toBe('4 people had to stay: a, b, c and 1 more.');
    expect(describeKept(['gone'], nameOf)).toBe('1 person had to stay.');
  });
});
