import { describe, expect, test } from 'bun:test';

const { sortAdminUsers } = await import('./adminUserSort.ts');

const base = { firstName: '', lastName: '', userName: '', email: '', accountStatus: 'active', role: 'user', accountType: 'regular', emailVerified: false, isAuthenticated: false, createdAtMs: 0, emailVerifiedAtMs: 0, identityVerifiedAtMs: 0 };
const users = [
  { ...base, id: 'c', firstName: 'carla', email: 'c@x.com', createdAtMs: 300, emailVerified: true, emailVerifiedAtMs: 310 },
  { ...base, id: 'a', firstName: 'Aaron', email: 'a@x.com', role: 'admin', createdAtMs: 100, emailVerified: true, isAuthenticated: true, identityVerifiedAtMs: 150 },
  { ...base, id: 'b', firstName: 'Ben', email: 'b@x.com' },
  { ...base, id: 'e' },
];
const ids = (list) => list.map((user) => user.id).join('');

describe('sortAdminUsers', () => {
  test('name A–Z and Z–A ignore case; nameless accounts last', () => {
    expect(ids(sortAdminUsers(users, 'name_asc'))).toBe('abce');
    expect(ids(sortAdminUsers(users, 'name_desc'))).toBe('cbae');
  });
  test('joined: newest and oldest first, unknown dates last', () => {
    expect(ids(sortAdminUsers(users, 'joined_desc'))).toBe('cabe');
    expect(ids(sortAdminUsers(users, 'joined_asc'))).toBe('acbe');
  });
  test('email verified first puts dated before undated; unverified first reverses the groups', () => {
    expect(ids(sortAdminUsers(users, 'email_verified_first'))).toBe('cabe');
    expect(ids(sortAdminUsers(users, 'email_unverified_first'))).toBe('beca');
  });
  test('ID verified first, then name for ties', () => {
    expect(ids(sortAdminUsers(users, 'id_verified_first'))).toBe('abce');
  });
});
