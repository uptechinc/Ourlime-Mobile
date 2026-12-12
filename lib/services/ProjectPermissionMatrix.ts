/**
 * eProjects action-based permissions (brief §9): one matrix of project roles to actions, separate from how a role is
 * displayed. No Firebase imports, so the website's client code imports it directly and the app keeps a copy in
 * Ourlime-Mobile/lib/services/ProjectPermissionMatrix.ts; keep the two in step.
 *
 * Roles stored in projects/{id}.teamMembers[uid].role:
 * - owner        everything, including deleting the project and transferring ownership;
 * - admin        everything except deleting or transferring the project;
 * - manager      runs the work: every task and milestone action, assignments, deliverable reviews and the report, but
 *                not project settings, membership or the project status;
 * - member       works on any task (create, edit, assign, delete, comment);
 * - contributor  adds tasks, edits and moves the tasks they created or are assigned to (assigning only themselves),
 *                and comments; never deletes or reassigns other people's work;
 * - viewer       reads only.
 * Clients and reviewers are not project roles (projectStakeholders); Community moderators and site administrators have
 * their own scopes. The server (AccessPolicyService, ProjectOperationAccess, TaskMutationService) and the Firestore
 * rules enforce this independently of either client.
 */
export type ProjectRoleId = 'owner' | 'admin' | 'manager' | 'member' | 'contributor' | 'viewer';
export type ProjectAction =
  | 'project.view' | 'project.edit' | 'project.manage_members' | 'project.transition' | 'project.delete' | 'project.transfer'
  | 'task.create' | 'task.edit_any' | 'task.edit_own' | 'task.assign_any' | 'task.delete' | 'task.comment'
  | 'milestone.manage' | 'deliverable.review' | 'report.export' | 'link.manage';

export const PROJECT_ROLE_IDS: readonly ProjectRoleId[] = ['owner', 'admin', 'manager', 'member', 'contributor', 'viewer'];
/** Roles a manager can give when inviting someone or changing a role (never owner: ownership is transferred). */
export const PROJECT_ASSIGNABLE_ROLES: readonly Exclude<ProjectRoleId, 'owner'>[] = ['admin', 'manager', 'member', 'contributor', 'viewer'];
export const PROJECT_ACTIONS: readonly ProjectAction[] = [
  'project.view', 'project.edit', 'project.manage_members', 'project.transition', 'project.delete', 'project.transfer',
  'task.create', 'task.edit_any', 'task.edit_own', 'task.assign_any', 'task.delete', 'task.comment',
  'milestone.manage', 'deliverable.review', 'report.export', 'link.manage',
];

const WORK: readonly ProjectAction[] = ['task.create', 'task.edit_any', 'task.edit_own', 'task.assign_any', 'task.delete', 'task.comment'];
const MATRIX: { [role in ProjectRoleId]: readonly ProjectAction[] } = {
  owner: PROJECT_ACTIONS,
  admin: PROJECT_ACTIONS.filter((action) => action !== 'project.delete' && action !== 'project.transfer'),
  manager: ['project.view', ...WORK, 'milestone.manage', 'deliverable.review', 'report.export', 'link.manage'],
  member: ['project.view', ...WORK, 'report.export'],
  contributor: ['project.view', 'task.create', 'task.edit_own', 'task.comment', 'report.export'],
  viewer: ['project.view', 'report.export'],
};

export const PROJECT_ROLE_COPY: { [role in ProjectRoleId]: { label: string; description: string } } = {
  owner: { label: 'Owner', description: 'Full control, including deleting the project and transferring ownership.' },
  admin: { label: 'Admin', description: 'Manages settings, people, status and all work.' },
  manager: { label: 'Project manager', description: 'Runs the work: tasks, assignments, milestones and reviews. Cannot change settings or people.' },
  member: { label: 'Member', description: 'Creates, edits, assigns and deletes any task.' },
  contributor: { label: 'Contributor', description: 'Adds tasks and works on the tasks they created or are assigned to.' },
  viewer: { label: 'Viewer', description: 'Can view the project but not change it.' },
};

export class ProjectPermissionMatrix {
  public isRole(value: unknown): value is ProjectRoleId {
    return typeof value === 'string' && (PROJECT_ROLE_IDS as readonly string[]).includes(value);
  }

  public isAssignableRole(value: unknown): value is Exclude<ProjectRoleId, 'owner'> {
    return typeof value === 'string' && (PROJECT_ASSIGNABLE_ROLES as readonly string[]).includes(value);
  }

  /** Deny by default: unknown roles and actions are refused. */
  public can(role: unknown, action: ProjectAction): boolean {
    return this.isRole(role) && MATRIX[role].includes(action);
  }

  public actions(role: unknown): ProjectAction[] {
    return this.isRole(role) ? [...MATRIX[role]] : [];
  }

  /**
   * Whether this role may change this task. `task.edit_any` covers every task; `task.edit_own` only a task the person
   * created or is assigned to (or one assigned to everyone).
   */
  public canEditTask(role: unknown, uid: string, task: { createdBy?: unknown; assignee?: unknown; assignees?: unknown; assignedToAll?: unknown }): boolean {
    if (this.can(role, 'task.edit_any')) return true;
    if (!this.can(role, 'task.edit_own')) return false;
    return this.ownsTask(uid, task);
  }

  public ownsTask(uid: string, task: { createdBy?: unknown; assignee?: unknown; assignees?: unknown; assignedToAll?: unknown }): boolean {
    if (!uid) return false;
    if (task.createdBy === uid || task.assignee === uid || task.assignedToAll === true) return true;
    return Array.isArray(task.assignees) && task.assignees.includes(uid);
  }

  /** Whether this role may set these assignees: anyone with task.assign_any; otherwise only nobody or themselves. */
  public canAssign(role: unknown, uid: string, assignees: readonly string[]): boolean {
    if (this.can(role, 'task.assign_any')) return true;
    return assignees.every((assignee) => assignee === uid);
  }

  /** Accepted roles that count as running the project's work (owner, admin, project manager). */
  public leads(role: unknown): boolean {
    return role === 'owner' || role === 'admin' || role === 'manager';
  }

  public label(role: unknown): string {
    return this.isRole(role) ? PROJECT_ROLE_COPY[role].label : 'Viewer';
  }
}

export const projectPermissions = new ProjectPermissionMatrix();
