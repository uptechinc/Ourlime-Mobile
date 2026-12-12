// Copied from the website (shared/ehubStoreRoles.ts); keep the two in step.
/**
 * Who may do what in one E-Hub storefront (E-Hub spec §8: action permissions, not display roles). The server checks
 * every store action against this matrix; Seller Center (web and app) reads the same answer to show or hide controls.
 * One copy for the website, the app's server (functions/src/web/shared) and the app (Ourlime-Mobile/lib/utils).
 *
 * - owner: everything.
 * - manager: create, edit, publish and hide listings; delete listings and read enquiries when the owner grants it.
 * - staff: create and edit listings that are not public (saved hidden); a manager or the owner publishes them.
 *   May read enquiries when the owner grants it.
 */
export const EHUB_STORE_ROLES = ['owner', 'manager', 'staff'] as const;
export type EHubStoreRole = (typeof EHUB_STORE_ROLES)[number];
/** Roles an owner can give a member they invite. */
export const EHUB_STORE_MEMBER_ROLES = ['manager', 'staff'] as const;
export type EHubStoreMemberRole = (typeof EHUB_STORE_MEMBER_ROLES)[number];

export const EHUB_STORE_ACTIONS = [
  'store.edit', 'store.status', 'store.team', 'store.transfer', 'store.credentials', 'store.export',
  'listing.edit', 'listing.publish', 'listing.delete', 'enquiry.read',
] as const;
export type EHubStoreAction = (typeof EHUB_STORE_ACTIONS)[number];

/** Actions a member holds only when the owner grants them (stored in the membership's permissions). */
export const EHUB_STORE_GRANTED_ACTIONS = ['listing.delete', 'enquiry.read'] as const satisfies readonly EHubStoreAction[];

const MATRIX: { [role in EHubStoreRole]: readonly EHubStoreAction[] } = {
  owner: EHUB_STORE_ACTIONS,
  manager: ['listing.edit', 'listing.publish', 'listing.delete', 'enquiry.read'],
  staff: ['listing.edit', 'enquiry.read'],
};

export const EHUB_STORE_ROLE_LABELS: { [role in EHubStoreRole]: string } = { owner: 'Owner', manager: 'Manager', staff: 'Staff' };

/** A stored member role; anything unknown (including records made before roles existed) is a manager. */
export function readEHubStoreMemberRole(value: unknown): EHubStoreMemberRole {
  return value === 'staff' ? 'staff' : 'manager';
}

/**
 * Whether this role may take this action. Members need the owner's grant for the granted actions (pass the
 * membership's permissions); the owner never does.
 */
export function canEHubStoreRole(role: EHubStoreRole, action: EHubStoreAction, granted: readonly string[] = []): boolean {
  if (!MATRIX[role].includes(action)) return false;
  if (role === 'owner') return true;
  return !(EHUB_STORE_GRANTED_ACTIONS as readonly string[]).includes(action) || granted.includes(action);
}

/** Every action this role may take, for clients to show the right controls. */
export function getEHubStoreAllowedActions(role: EHubStoreRole, granted: readonly string[] = []): EHubStoreAction[] {
  return EHUB_STORE_ACTIONS.filter((action) => canEHubStoreRole(role, action, granted));
}
