/**
 * Communities permission model: one `can(actor, action, community)` for the website's API routes, both clients and the
 * Cloud Functions. Three identical copies are kept: shared/communityPermissions.ts (website, canonical),
 * functions/src/web/shared/communityPermissions.ts (Cloud Functions) and Ourlime-Mobile/lib/communityPermissions.ts
 * (app). functions/tests/community-permissions.test.cjs fails when they drift. firestore.rules mirrors the parts the rules
 * enforce on direct client writes (isCommunityStaff, canPostInCommunity, canReadCommunityPosts); everything else is
 * written by the manageCommunityWorkspace function, which calls can() itself.
 *
 * Permissions are granted per action, not per role name: ROLE_DEFAULTS is only the starting matrix, and a Community may
 * grant or withdraw the actions in OVERRIDABLE_ACTIONS for members and moderators (community.rolePermissions).
 * This file has no imports so every runtime can compile it as is.
 */

export type CommunityRole = 'owner' | 'admin' | 'moderator' | 'member' | 'none';

export type CommunityActor = {
  uid: string | null;
  role: CommunityRole;
  isSiteAdmin: boolean;
  isBanned: boolean;
  isVerified: boolean;
};

export type CommunityModuleId =
  | 'feed' | 'chats' | 'noticeboard' | 'discussions' | 'events' | 'calendar' | 'polls' | 'resources'
  | 'forms' | 'committees' | 'members' | 'projects' | 'learning';

/** Tab order. Search, About and Rules are always available and are not modules. */
export const COMMUNITY_MODULE_IDS: readonly CommunityModuleId[] = [
  'feed', 'chats', 'noticeboard', 'discussions', 'events', 'calendar', 'polls', 'resources', 'forms', 'committees', 'members', 'projects', 'learning',
];

/** Modules a Community has when it has never been configured. Existing tabs stay on; new optional modules start off. */
export const COMMUNITY_MODULE_DEFAULTS: { [moduleId in CommunityModuleId]: boolean } = {
  feed: true, chats: true, noticeboard: true, discussions: true, events: true, calendar: true, polls: true, resources: true,
  forms: false, committees: false, members: true, projects: true, learning: true,
};

export const COMMUNITY_MODULE_LABELS: { [moduleId in CommunityModuleId]: string } = {
  feed: 'Posts', chats: 'Chats', noticeboard: 'Noticeboard', discussions: 'Discussions', events: 'Events', calendar: 'Calendar', polls: 'Polls',
  resources: 'Resources', forms: 'Forms', committees: 'Committees', members: 'Members', projects: 'Projects', learning: 'Learning',
};

export const COMMUNITY_MODULE_DESCRIPTIONS: { [moduleId in CommunityModuleId]: string } = {
  feed: 'Posts, comments and reactions.',
  chats: 'Announcements and group chats for members.',
  noticeboard: 'Official notices members can acknowledge.',
  discussions: 'Forum threads with replies.',
  events: 'Events members host and attend.',
  calendar: 'Events, notice deadlines and form dates in one place.',
  polls: 'Quick polls for members.',
  resources: 'A library of useful links and documents.',
  forms: 'Sign-ups, surveys and applications.',
  committees: 'Smaller groups inside the Community.',
  members: 'The member list and an opt-in member directory.',
  projects: 'Projects linked to this Community.',
  learning: 'Courses linked to this Community.',
};

export const COMMUNITY_MODULE_LABEL_MAX = 24;

export type CommunityModuleConfig = { [moduleId in CommunityModuleId]: boolean };
export type CommunityModuleLabels = { [moduleId in CommunityModuleId]?: string };

export type CommunityVisibility = 'public' | 'private' | 'hidden';

export type CommunityAction =
  | 'community.view' | 'community.delete' | 'settings.manage' | 'modules.manage' | 'rules.manage' | 'audit.view' | 'analytics.view'
  | 'member.approve' | 'member.remove' | 'member.ban' | 'member.roleChange'
  | 'post.create' | 'post.react' | 'post.moderate'
  | 'chat.view' | 'chat.create' | 'chat.manage'
  | 'event.create' | 'poll.create'
  | 'notice.view' | 'notice.create' | 'notice.acknowledge' | 'notice.viewAcknowledgements'
  | 'discussion.view' | 'discussion.create' | 'discussion.reply' | 'discussion.moderate'
  | 'calendar.view'
  | 'resource.view' | 'resource.upload' | 'resource.manage'
  | 'form.view' | 'form.create' | 'form.respond' | 'form.viewResponses'
  | 'committee.view' | 'committee.manage'
  | 'directory.view' | 'directory.join'
  | 'search.use';

export const COMMUNITY_ACTIONS: readonly CommunityAction[] = [
  'community.view', 'community.delete', 'settings.manage', 'modules.manage', 'rules.manage', 'audit.view', 'analytics.view',
  'member.approve', 'member.remove', 'member.ban', 'member.roleChange',
  'post.create', 'post.react', 'post.moderate',
  'chat.view', 'chat.create', 'chat.manage',
  'event.create', 'poll.create',
  'notice.view', 'notice.create', 'notice.acknowledge', 'notice.viewAcknowledgements',
  'discussion.view', 'discussion.create', 'discussion.reply', 'discussion.moderate',
  'calendar.view',
  'resource.view', 'resource.upload', 'resource.manage',
  'form.view', 'form.create', 'form.respond', 'form.viewResponses',
  'committee.view', 'committee.manage',
  'directory.view', 'directory.join',
  'search.use',
];

/** The module an action belongs to; a disabled module refuses its actions to everyone. */
const MODULE_OF_ACTION: { [action in CommunityAction]?: CommunityModuleId } = {
  'post.create': 'feed', 'post.react': 'feed', 'post.moderate': 'feed',
  'chat.view': 'chats', 'chat.create': 'chats', 'chat.manage': 'chats',
  'event.create': 'events', 'poll.create': 'polls',
  'notice.view': 'noticeboard', 'notice.create': 'noticeboard', 'notice.acknowledge': 'noticeboard', 'notice.viewAcknowledgements': 'noticeboard',
  'discussion.view': 'discussions', 'discussion.create': 'discussions', 'discussion.reply': 'discussions', 'discussion.moderate': 'discussions',
  'calendar.view': 'calendar',
  'resource.view': 'resources', 'resource.upload': 'resources', 'resource.manage': 'resources',
  'form.view': 'forms', 'form.create': 'forms', 'form.respond': 'forms', 'form.viewResponses': 'forms',
  'committee.view': 'committees', 'committee.manage': 'committees',
  'directory.view': 'members', 'directory.join': 'members',
};

/** What a signed-in non-member may do in a Community whose content is public. */
const VISITOR_ACTIONS: readonly CommunityAction[] = [
  'community.view', 'post.react', 'notice.view', 'discussion.view', 'calendar.view', 'resource.view', 'search.use',
];

const MEMBER_ACTIONS: readonly CommunityAction[] = [
  ...VISITOR_ACTIONS,
  'post.create', 'event.create', 'poll.create', 'notice.acknowledge', 'discussion.create', 'discussion.reply',
  'form.view', 'form.respond', 'committee.view', 'directory.view', 'directory.join', 'chat.view',
];

const MODERATOR_ACTIONS: readonly CommunityAction[] = [
  ...MEMBER_ACTIONS,
  'post.moderate', 'member.approve', 'audit.view', 'notice.create', 'notice.viewAcknowledgements', 'discussion.moderate', 'resource.upload', 'chat.create',
];

const ADMIN_ACTIONS: readonly CommunityAction[] = [
  ...MODERATOR_ACTIONS,
  'settings.manage', 'modules.manage', 'rules.manage', 'analytics.view', 'member.remove', 'member.ban', 'member.roleChange',
  'resource.manage', 'form.create', 'form.viewResponses', 'committee.manage', 'chat.manage',
];

export const ROLE_DEFAULTS: { [role in Exclude<CommunityRole, 'owner'>]: readonly CommunityAction[] } = {
  none: VISITOR_ACTIONS,
  member: MEMBER_ACTIONS,
  moderator: MODERATOR_ACTIONS,
  admin: ADMIN_ACTIONS,
};

/** Actions a Community may grant or withdraw for its members and moderators (community.rolePermissions). */
export const OVERRIDABLE_ACTIONS: readonly CommunityAction[] = [
  'event.create', 'poll.create', 'notice.create', 'discussion.create', 'discussion.reply', 'resource.upload', 'form.create',
  'form.viewResponses', 'directory.view', 'chat.create',
];

/** Roles whose defaults a Community may change. */
export const OVERRIDABLE_ROLES = ['member', 'moderator'] as const;
export type CommunityOverridableRole = typeof OVERRIDABLE_ROLES[number];

/** Per-role grants (true) and withdrawals (false) of OVERRIDABLE_ACTIONS; a missing action keeps the role default. */
export type CommunityRolePermissions = { [role in CommunityOverridableRole]: { [action: string]: boolean } };

/** Plain-language names for the overridable actions (staff settings screens). */
export const COMMUNITY_OVERRIDE_LABELS: { [action: string]: string } = {
  'event.create': 'Host events',
  'poll.create': 'Create polls',
  'notice.create': 'Post notices',
  'discussion.create': 'Start discussions',
  'discussion.reply': 'Reply to discussions',
  'resource.upload': 'Add resources',
  'form.create': 'Create forms',
  'form.viewResponses': 'See form responses',
  'directory.view': 'See the member directory',
  'chat.create': 'Create chats',
};

/** Keeps only known roles, overridable actions and boolean values. */
export function sanitizeCommunityRolePermissions(raw: unknown): CommunityRolePermissions {
  const source = isObject(raw) ? raw : {};
  const result: CommunityRolePermissions = { member: {}, moderator: {} };
  OVERRIDABLE_ROLES.forEach((role) => {
    const forRole = isObject(source[role]) ? source[role] as { [key: string]: unknown } : {};
    OVERRIDABLE_ACTIONS.forEach((action) => {
      if (typeof forRole[action] === 'boolean') result[role][action] = forRole[action] as boolean;
    });
  });
  return result;
}

/** What a member or moderator may do by default, before any override. */
export function communityRoleDefault(role: CommunityOverridableRole, action: CommunityAction): boolean {
  return ROLE_DEFAULTS[role].includes(action);
}

/** Creating or reacting needs a verified account when the Community asks for verified members only. */
const PARTICIPATION_ACTIONS: readonly CommunityAction[] = [
  'post.create', 'post.react', 'event.create', 'poll.create', 'notice.create', 'discussion.create', 'discussion.reply',
  'resource.upload', 'form.create', 'form.respond', 'directory.join', 'chat.create',
];

/** The fields can() reads. Every field is optional and untrusted: Firestore data is passed straight in. */
export type CommunityPolicySource = {
  userId?: unknown;
  isPrivate?: unknown;
  privacy?: unknown;
  visibility?: unknown;
  postingPermission?: unknown;
  verifiedMembersOnly?: unknown;
  modules?: unknown;
  moduleLabels?: unknown;
  rolePermissions?: unknown;
};

const isObject = (value: unknown): value is { [key: string]: unknown } => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Whether posts, comments and the other modules are for members only (private, including hidden-and-private). */
export function isCommunityContentPrivate(community: CommunityPolicySource): boolean {
  return community.isPrivate === true || community.privacy === 'private';
}

/** Hidden Communities are left out of listings and search; their content follows isPrivate. */
export function isCommunityHidden(community: CommunityPolicySource): boolean {
  return community.visibility === 'hidden';
}

export function communityVisibility(community: CommunityPolicySource): CommunityVisibility {
  if (isCommunityHidden(community)) return 'hidden';
  return isCommunityContentPrivate(community) ? 'private' : 'public';
}

/** A Community appears in directories, search and recommendations unless it is hidden; its own members still see it. */
export function isCommunityListed(community: CommunityPolicySource, viewerIsMemberOrOwner: boolean): boolean {
  return !isCommunityHidden(community) || viewerIsMemberOrOwner;
}

export function resolveCommunityModules(community: CommunityPolicySource): CommunityModuleConfig {
  const stored = isObject(community.modules) ? community.modules : {};
  const resolved = { ...COMMUNITY_MODULE_DEFAULTS };
  COMMUNITY_MODULE_IDS.forEach((moduleId) => {
    if (typeof stored[moduleId] === 'boolean') resolved[moduleId] = stored[moduleId] as boolean;
  });
  return resolved;
}

export function isCommunityModuleEnabled(community: CommunityPolicySource, moduleId: CommunityModuleId): boolean {
  return resolveCommunityModules(community)[moduleId];
}

/** Keeps only known module ids with boolean values; the feed cannot be turned off. */
export function sanitizeCommunityModules(raw: unknown): CommunityModuleConfig {
  const resolved = resolveCommunityModules({ modules: raw });
  resolved.feed = true;
  return resolved;
}

/** Custom labels are stored separately from the stable module ids. Empty or default labels are dropped. */
export function sanitizeCommunityModuleLabels(raw: unknown): CommunityModuleLabels {
  const source = isObject(raw) ? raw : {};
  const labels: CommunityModuleLabels = {};
  COMMUNITY_MODULE_IDS.forEach((moduleId) => {
    const value = source[moduleId];
    if (typeof value !== 'string') return;
    const label = value.replace(/\s+/g, ' ').trim().slice(0, COMMUNITY_MODULE_LABEL_MAX);
    if (label && label !== COMMUNITY_MODULE_LABELS[moduleId]) labels[moduleId] = label;
  });
  return labels;
}

export function communityModuleLabel(community: CommunityPolicySource, moduleId: CommunityModuleId): string {
  return sanitizeCommunityModuleLabels(community.moduleLabels)[moduleId] ?? COMMUNITY_MODULE_LABELS[moduleId];
}

export function moduleOfAction(action: CommunityAction): CommunityModuleId | null {
  return MODULE_OF_ACTION[action] ?? null;
}

/** A membership record's role (owner comes from the Community document, not the membership). */
export function communityRoleFromMembership(
  uid: string | null,
  community: CommunityPolicySource,
  membership: { isMember?: unknown; role?: unknown; isAdmin?: unknown } | null | undefined,
): CommunityRole {
  if (!uid) return 'none';
  if (typeof community.userId === 'string' && community.userId === uid) return 'owner';
  if (!membership || membership.isMember !== true) return 'none';
  if (membership.role === 'admin' || membership.isAdmin === true) return 'admin';
  if (membership.role === 'moderator') return 'moderator';
  return 'member';
}

export function isCommunityStaffRole(role: CommunityRole): boolean {
  return role === 'owner' || role === 'admin' || role === 'moderator';
}

function roleOverride(community: CommunityPolicySource, role: CommunityRole, action: CommunityAction): boolean | null {
  if ((role !== 'member' && role !== 'moderator') || !OVERRIDABLE_ACTIONS.includes(action)) return null;
  const overrides = isObject(community.rolePermissions) ? community.rolePermissions : {};
  const forRole = isObject(overrides[role]) ? overrides[role] as { [key: string]: unknown } : {};
  return typeof forRole[action] === 'boolean' ? forRole[action] as boolean : null;
}

/** Mirrors canCreateCommunityContent (website) and canPostInCommunity (firestore.rules). */
function canPost(actor: CommunityActor, community: CommunityPolicySource): boolean {
  const permission = typeof community.postingPermission === 'string' ? community.postingPermission : 'members';
  if (permission === 'owner') return false;
  if (permission === 'admins') return actor.role === 'admin' || actor.role === 'moderator';
  if (permission === 'everyone') return actor.role !== 'none' || !isCommunityContentPrivate(community);
  return actor.role !== 'none';
}

export function can(actor: CommunityActor, action: CommunityAction, community: CommunityPolicySource): boolean {
  if (actor.isBanned && !actor.isSiteAdmin) return false;
  const contentPrivate = isCommunityContentPrivate(community);
  if (action === 'community.view') {
    return actor.isSiteAdmin || actor.role !== 'none' || !contentPrivate;
  }
  if (!actor.uid) return false;
  const moduleId = moduleOfAction(action);
  if (moduleId && !isCommunityModuleEnabled(community, moduleId)) return false;
  // Chats are private to the Community, also in a public one: site administrators get no more than their role in it.
  const isChatAction = moduleId === 'chats';
  if (isChatAction && (actor.role === 'none' || actor.isBanned)) return false;
  if ((actor.isSiteAdmin && !isChatAction) || actor.role === 'owner') return true;
  // Outside a private Community nobody but its members may do anything.
  if (actor.role === 'none' && contentPrivate) return false;
  if (community.verifiedMembersOnly === true && !actor.isVerified && PARTICIPATION_ACTIONS.includes(action)) return false;
  if (action === 'post.create') return canPost(actor, community);
  const override = roleOverride(community, actor.role, action);
  if (override !== null) return override;
  return ROLE_DEFAULTS[actor.role].includes(action);
}

/** Every action's answer for one viewer, for clients that show or hide controls (the server checks again). */
export function communityPermissionMap(actor: CommunityActor, community: CommunityPolicySource): { [action in CommunityAction]: boolean } {
  const result = {} as { [action in CommunityAction]: boolean };
  COMMUNITY_ACTIONS.forEach((action) => { result[action] = can(actor, action, community); });
  return result;
}

const VIEW_ACTION_OF_MODULE: { [moduleId in CommunityModuleId]: CommunityAction } = {
  feed: 'community.view', chats: 'chat.view', noticeboard: 'notice.view', discussions: 'discussion.view', events: 'community.view', calendar: 'calendar.view',
  polls: 'community.view', resources: 'resource.view', forms: 'form.view', committees: 'committee.view', members: 'community.view',
  projects: 'community.view', learning: 'community.view',
};

export type CommunityTabEntry = { moduleId: CommunityModuleId; label: string };

/** The action that decides whether a module's tab is shown (for clients that hold a server permission map). */
export function communityModuleViewAction(moduleId: CommunityModuleId): CommunityAction {
  return VIEW_ACTION_OF_MODULE[moduleId];
}

/** The tabs a viewer sees: enabled modules they may open, in COMMUNITY_MODULE_IDS order, with the Community's labels. */
export function communityTabs(actor: CommunityActor, community: CommunityPolicySource): CommunityTabEntry[] {
  const modules = resolveCommunityModules(community);
  return COMMUNITY_MODULE_IDS
    .filter((moduleId) => modules[moduleId] && can(actor, VIEW_ACTION_OF_MODULE[moduleId], community))
    .map((moduleId) => ({ moduleId, label: communityModuleLabel(community, moduleId) }));
}
