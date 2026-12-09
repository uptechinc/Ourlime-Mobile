/** Sorting for the admin user list ("Sort by" in the Filters sheet), matching the website's sortable columns. */
export type AdminUserSort =
  | 'name_asc' | 'name_desc' | 'email_asc' | 'email_desc' | 'joined_desc' | 'joined_asc'
  | 'status' | 'role' | 'account' | 'email_verified_first' | 'email_unverified_first' | 'id_verified_first' | 'id_unverified_first';

export const DEFAULT_ADMIN_USER_SORT: AdminUserSort = 'name_asc';

export const ADMIN_USER_SORT_OPTIONS: { value: AdminUserSort; label: string }[] = [
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'email_asc', label: 'Email A–Z' },
  { value: 'email_desc', label: 'Email Z–A' },
  { value: 'joined_desc', label: 'Newest joined' },
  { value: 'joined_asc', label: 'Oldest joined' },
  { value: 'status', label: 'Status' },
  { value: 'role', label: 'Role' },
  { value: 'account', label: 'Account type' },
  { value: 'email_verified_first', label: 'Email verified first' },
  { value: 'email_unverified_first', label: 'Email unverified first' },
  { value: 'id_verified_first', label: 'ID verified first' },
  { value: 'id_unverified_first', label: 'ID unverified first' },
];

export type SortableAdminUser = {
  firstName: string; lastName: string; userName: string; email: string;
  accountStatus: string; role: string; accountType: string;
  emailVerified: boolean; isAuthenticated: boolean;
  createdAtMs: number; emailVerifiedAtMs: number; identityVerifiedAtMs: number;
};

export const adminUserDisplayName = (user: SortableAdminUser): string =>
  `${user.firstName} ${user.lastName}`.trim() || user.userName || user.email;

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Empty values always sort last, whatever the direction. */
function compareText(a: string, b: string, sign: number): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return sign * collator.compare(a, b);
}

/** Missing dates (0) always sort last. */
function compareDate(a: number, b: number, sign: number): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return sign * (a - b);
}

/** Verified first (sign 1) or unverified first (sign -1); verified accounts then by date, undated last. */
function compareVerification(verifiedA: boolean, atA: number, verifiedB: boolean, atB: number, sign: number): number {
  if (verifiedA !== verifiedB) return sign * (verifiedA ? -1 : 1);
  return verifiedA ? compareDate(atA, atB, 1) : 0;
}

export function sortAdminUsers<T extends SortableAdminUser>(users: T[], sort: AdminUserSort): T[] {
  const compare = (a: T, b: T): number => {
    switch (sort) {
      case 'name_asc': return compareText(adminUserDisplayName(a), adminUserDisplayName(b), 1);
      case 'name_desc': return compareText(adminUserDisplayName(a), adminUserDisplayName(b), -1);
      case 'email_asc': return compareText(a.email, b.email, 1);
      case 'email_desc': return compareText(a.email, b.email, -1);
      case 'joined_desc': return compareDate(a.createdAtMs, b.createdAtMs, -1);
      case 'joined_asc': return compareDate(a.createdAtMs, b.createdAtMs, 1);
      case 'status': return compareText(a.accountStatus || 'active', b.accountStatus || 'active', 1);
      case 'role': return compareText(a.role || 'user', b.role || 'user', 1);
      case 'account': return compareText(a.accountType || 'regular', b.accountType || 'regular', 1);
      case 'email_verified_first': return compareVerification(a.emailVerified, a.emailVerifiedAtMs, b.emailVerified, b.emailVerifiedAtMs, 1);
      case 'email_unverified_first': return compareVerification(a.emailVerified, a.emailVerifiedAtMs, b.emailVerified, b.emailVerifiedAtMs, -1);
      case 'id_verified_first': return compareVerification(a.isAuthenticated, a.identityVerifiedAtMs, b.isAuthenticated, b.identityVerifiedAtMs, 1);
      case 'id_unverified_first': return compareVerification(a.isAuthenticated, a.identityVerifiedAtMs, b.isAuthenticated, b.identityVerifiedAtMs, -1);
    }
  };
  // Ties fall back to name A–Z so the order is stable.
  return [...users].sort((a, b) => compare(a, b) || compareText(adminUserDisplayName(a), adminUserDisplayName(b), 1));
}
