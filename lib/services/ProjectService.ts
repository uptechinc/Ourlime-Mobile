import { durableWorkService } from './DurableWorkService';
import { nativeSessionService } from './NativeSessionService';
import { nativeTaskService } from './NativeTaskService';
import { projectWorkspacePageService, type ProjectWorkspacePageUpdate } from './ProjectWorkspacePageService';
import { projectWorkspaceLiveService } from './ProjectWorkspaceLiveService';
import { projectWorkspaceCacheService } from './ProjectWorkspaceCacheService';
import { contentDraftService } from './ContentDraftService';
import { pageAccessService } from './PageAccessService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { decodeProjectFileLink, projectFileOpenError, projectFilePath, projectFileRequest, type ProjectFileTarget } from './ProjectFileLinkRules';
import { auth, db, storage } from '@/lib/firebaseConfig';
import { reliabilityDecoder } from './ReliabilityDecoderService';
import { PROJECT_TIMER_DOCUMENT, projectTimerRules } from './ProjectTimerRules';
import { projectModuleRules } from './ProjectModuleRules';
import { readAuditChange } from './ProjectTaskActivityRules';
import { projectScheduleRules } from './ProjectScheduleRules';
import { projectInviteExpiryRules } from './ProjectInviteExpiryRules';
import { projectLifecycleRules } from './ProjectLifecycleRules';
import { projectPermissions } from './ProjectPermissionMatrix';
import { projectTaskStatusRules } from './ProjectTaskStatusRules';
import { readWorkflow } from '@/lib/types/projectWork';
import { accountLifecycleVisibilityService } from '@/lib/services/AccountLifecycleVisibilityService';
import type {
  ActiveTaskTimer,
  Comment,
  CreateProjectInput,
  CreateTaskInput,
  FileAttachment,
  FullTaskInput,
  Milestone,
  MilestoneFieldUpdate,
  PickedTaskFile,
  ProjectLoadError,
  ProjectPlanTier,
  RecurrenceRule,
  TaskFieldUpdate,
  TaskTemplate,
  TaskTemplateInput,
  ProjectMembershipStatus,
  ProjectEmailInvitation,
  ProjectMutationAction,
  ProjectMutationCapability,
  ProjectActivityCursor,
  ProjectActivityEvent,
  ProjectActivityPage,
  ProjectActivityType,
  ProjectCommunityLink,
  CommunityLinkCandidate,
  CommunityLinkResultStatus,
  ProjectTransitionInput,
  ProjectOutcomeInput,
  ProjectRecord,
  ProjectRole,
  ProjectSettingsUpdate,
  ProjectStatus,
  Status,
  SubTask,
  SubTaskUpdate,
  ArchivedTaskSummary,
  Task,
  TaskAuditLogEntry,
  TeamMember,
  TimeEntry,
} from '@/lib/types/project';


type ProjectDocument = {
  name?: unknown;
  description?: unknown;
  ownerId?: unknown;
  ownerName?: unknown;
  status?: unknown;
  progress?: unknown;
  totalTasks?: unknown;
  completedTasks?: unknown;
  color?: unknown;
  updatedAt?: unknown;
  createdAt?: unknown;
  dueDate?: unknown;
  endDate?: unknown;
  planTier?: unknown;
  automationRules?: unknown;
  visibility?: unknown;
  tags?: unknown;
  statusChangedAt?: unknown;
  statusChangedBy?: unknown;
  communityLink?: unknown;
  modules?: unknown;
  latestOutcomeId?: unknown;
  context?: unknown;
  organizationName?: unknown;
  workflow?: unknown;
  teamMembers?: Record<string, { role?: unknown; membershipStatus?: unknown; invitedByName?: unknown; inviteExpiresAt?: unknown }>;
  memberUids?: string[];
};

const DIRECTORY_TASK_LIMIT = 50;
const DIRECTORY_MILESTONE_LIMIT = 25;
/** How long a member's name and picture are reused before they are read again. */
const MEMBER_PROFILE_FRESH_MS = 10 * 60 * 1000;
const EARLIEST_DIRECTORY_DUE_DAY = '1900-01-01';

type MemberProfile = { name: string; userName: string; email: string; avatar: string };

type ProjectDirectoryInputs = {
  tasks: Task[];
  overdueCandidates: Task[];
  milestones: Milestone[];
  taskScanCapped: boolean;
  milestoneScanCapped: boolean;
};

const PROJECT_ACTIVITY_TYPES: readonly Exclude<ProjectActivityType, 'unknown'>[] = [
  'project.created', 'project.status_changed', 'project.deleted', 'project.ownership_transferred', 'project.settings_changed',
  'member.invited', 'member.invite_cancelled', 'member.joined', 'member.declined', 'member.left', 'member.removed', 'member.role_changed',
  'milestone.created', 'milestone.updated', 'milestone.completed', 'milestone.reopened', 'milestone.deleted',
  'community.link_requested', 'community.link_cancelled', 'community.link_approved', 'community.link_declined', 'community.link_ended',
  'project.modules_changed', 'project.outcome_recorded',
  'deliverable.created', 'deliverable.updated', 'deliverable.evidence_added', 'deliverable.evidence_removed', 'deliverable.submitted',
  'deliverable.accepted', 'deliverable.changes_requested', 'deliverable.reopened', 'deliverable.shared', 'deliverable.deleted',
  'register.created', 'register.updated', 'register.status_changed', 'register.deleted',
  'stakeholder.invited', 'stakeholder.joined', 'stakeholder.declined', 'stakeholder.left', 'stakeholder.removed', 'stakeholder.role_changed',
  'milestone.shared', 'question.asked', 'question.answered',
  'automation.settings_changed', 'automation.reminder_sent', 'automation.task_completed',
  'meeting.created', 'meeting.updated', 'meeting.deleted', 'meeting.action_converted',
  'contribution.request_created', 'contribution.request_updated', 'contribution.request_closed', 'contribution.offer_accepted', 'contribution.offer_declined',
  'project.cancellation_requested', 'project.cancellation_withdrawn', 'project.cancellation_approved', 'project.cancellation_declined', 'project.cancellation_expired', 'project.impact_published', 'project.impact_unpublished', 'community.impact_share_requested', 'community.impact_shared', 'community.impact_share_declined', 'community.impact_share_ended',
];
const PROJECT_ACTIVITY_SUBJECTS: readonly ProjectActivityEvent['subjectKind'][] = [
  'project', 'member', 'email_invite', 'milestone', 'community', 'deliverable', 'risk', 'issue', 'decision', 'change_request', 'stakeholder', 'question', 'outcome', 'task', 'meeting', 'contribution_request',
];
export const PROJECT_ACTIVITY_PAGE_SIZE = 20;
/** Same limits the server enforces (website functions/src/ProjectMilestoneService.ts). */
export const MILESTONE_NAME_LIMIT = 120;

export class ProjectService {
  private static instance: ProjectService;
  private readonly projectCache = new Map<string, { viewerId: string; project: ProjectRecord }>();
  private readonly memberProfiles = new Map<string, { loadedAt: number; profile: MemberProfile }>();

  private constructor() {}
  private get database() { return db; }

  public static getInstance(): ProjectService {
    if (!ProjectService.instance) ProjectService.instance = new ProjectService();
    return ProjectService.instance;
  }

  public getMutationCapability(
    action: ProjectMutationAction,
    project: ProjectRecord | null,
    context: { signedIn: boolean; sessionReady: boolean; pageCanMutate: boolean; mutationInFlight?: boolean },
  ): ProjectMutationCapability {
    if (!context.signedIn) return { allowed: false, reason: 'Sign in to make changes to E-Projects.' };
    if (!context.sessionReady) return { allowed: false, reason: 'Your secure session is still connecting. Try again in a moment.' };
    if (!context.pageCanMutate) return { allowed: false, reason: 'E-Projects is currently read-only for your account.' };
    if (context.mutationInFlight) return { allowed: false, reason: 'Another project change is still being saved.' };
    if (action === 'create_project') return { allowed: true };
    if (!project) return { allowed: false, reason: 'This project is not available.' };
    if (!projectLifecycleRules.isWritable(project.status)) return { allowed: false, reason: 'This project is read-only until an owner or admin reopens it.' };
    if (project.membershipStatus !== 'accepted') return { allowed: false, reason: 'Accept the project invitation before making changes.' };
    if (action === 'invite' && !projectPermissions.can(project.role, 'project.manage_members')) return { allowed: false, reason: 'Only project owners and admins can invite members.' };
    if (action === 'create_task' && !projectPermissions.can(project.role, 'task.create')) return { allowed: false, reason: 'Viewers cannot change project content.' };
    if (action !== 'create_task' && !projectPermissions.can(project.role, 'task.edit_own')) return { allowed: false, reason: 'Viewers cannot change project content.' };
    return { allowed: true };
  }

  public async saveTaskDraft(projectId: string, draft: CreateTaskInput): Promise<void> {
    await AsyncStorage.setItem(`taskDraft:${this.requireUserId()}:${projectId}`, JSON.stringify(draft));
  }
  public async loadTaskDraft(projectId: string): Promise<CreateTaskInput | null> {
    const saved = await AsyncStorage.getItem(`taskDraft:${this.requireUserId()}:${projectId}`);
    if (!saved) return null;
    const draft: Partial<CreateTaskInput> = JSON.parse(saved);
    if (typeof draft.title !== 'string' || typeof draft.description !== 'string') return null;
    return { title: draft.title, description: draft.description,
      priority: draft.priority === 'high' || draft.priority === 'low' ? draft.priority : 'medium',
      status: projectTaskStatusRules.read(draft.status),
      assignee: this.requireUserId() };
  }
  public async clearTaskDraft(projectId: string): Promise<void> {
    await AsyncStorage.removeItem(`taskDraft:${this.requireUserId()}:${projectId}`);
  }

  public async listForCurrentUser(): Promise<ProjectRecord[]> {
    const userId = this.requireUserId();
    const [memberSnapshot, ownerSnapshot] = await Promise.all([
      getDocs(query(collection(this.database, 'projects'), where('memberUids', 'array-contains', userId))),
      getDocs(query(collection(this.database, 'projects'), where('ownerId', '==', userId))),
    ]);
    const projectDocuments = [...new Map(
      [...memberSnapshot.docs, ...ownerSnapshot.docs].map((projectDocument) => [projectDocument.id, projectDocument] as const),
    ).values()];
    const projects: ProjectRecord[] = projectDocuments
      .filter((projectSnapshot: QueryDocumentSnapshot) => !this.isProjectHidden(projectSnapshot.data()))
      // An invitation that came by email and expired is no longer shown to the invitee (website decision D3).
      .filter((projectSnapshot: QueryDocumentSnapshot) => !this.isInviteExpired((projectSnapshot.data() as ProjectDocument).teamMembers?.[userId]))
      .map((projectSnapshot: QueryDocumentSnapshot) => this.mapProject(projectSnapshot, userId));
    const ownerIds = [...new Set(projects.map((project) => project.ownerId).filter(Boolean))];
    const ownerEntries = await Promise.all(ownerIds.map(async (ownerId) => [ownerId, await this.resolveUserName(ownerId)] as const));
    const ownerNames = new Map(ownerEntries);
    const resolvedProjects = projects
      .map((project) => ({ ...project, ownerName: project.ownerName || ownerNames.get(project.ownerId) || 'Project owner' }))
      .sort((leftProject, rightProject) => rightProject.updatedAt.getTime() - leftProject.updatedAt.getTime());
    resolvedProjects.forEach((project) => this.projectCache.set(project.id, { viewerId: userId, project }));
    return resolvedProjects;
  }

  public getCachedProject(projectId: string): ProjectRecord | null {
    const cached = this.projectCache.get(projectId);
    return cached && cached.viewerId === auth.currentUser?.uid ? cached.project : null;
  }

  public async getProject(projectId: string): Promise<{ project: ProjectRecord; teamMembers: TeamMember[] }> {
    const userId = this.requireUserId();
    const projectDocument = await getDoc(doc(this.database, 'projects', projectId));
    if (!projectDocument.exists() || this.isProjectHidden(projectDocument.data())) throw new Error('Project not found');
    const project = this.mapProject(projectDocument as QueryDocumentSnapshot, userId);
    project.ownerName = await this.resolveUserName(project.ownerId);
    const data = projectDocument.data() as ProjectDocument;
    // An expired email invitation is hidden from the invitee, as if it were never sent.
    if (project.ownerId !== userId && this.isInviteExpired(data.teamMembers?.[userId])) throw new Error('Project not found');
    const teamMembers = await this.loadMembers(data, project.ownerId);
    this.projectCache.set(project.id, { viewerId: userId, project });
    return { project, teamMembers };
  }

  /** The project's people with their names and pictures, pending invitations included. */
  private async loadMembers(data: ProjectDocument, ownerId: string): Promise<TeamMember[]> {
    return await Promise.all(Object.entries(data.teamMembers ?? {}).map(async ([memberId, memberData]): Promise<TeamMember> => {
      const profile = await this.resolveUserProfile(memberId);
      return {
        id: memberId,
        name: profile.name,
        ...(profile.userName ? { userName: profile.userName } : {}),
        email: profile.email,
        avatar: profile.avatar,
        role: this.readRole(memberData?.role),
        membershipStatus: this.readMembershipStatus(memberData?.membershipStatus, memberId === ownerId),
        inviteExpired: memberId !== ownerId && this.isInviteExpired(memberData),
        status: 'offline',
        isOwner: memberId === ownerId,
      };
    }));
  }

  /**
   * The project's people, live: someone invited, joining, leaving or changing role shows without reopening the project.
   * Starts from the copy on the phone. Profiles are read once and reused.
   */
  public subscribeToMembers(projectId: string, onUpdate: (members: TeamMember[]) => void, onError: (error: Error) => void): () => void {
    const viewerId = this.requireUserId();
    let active = true;
    let request = 0;
    let shownKey = '';
    const isCurrent = (): boolean => active && auth.currentUser?.uid === viewerId;
    void projectWorkspaceCacheService.read(viewerId, projectId, 'members').then((saved) => { if (saved && !shownKey && isCurrent()) onUpdate(saved); });
    const unsubscribe = onSnapshot(doc(this.database, 'projects', projectId), (snapshot) => {
      // Without a connection an empty answer only means "not loaded yet".
      if (!isCurrent() || !snapshot.exists()) return;
      const data = snapshot.data() as ProjectDocument;
      const key = JSON.stringify([data.ownerId, data.teamMembers ?? {}]);
      if (key === shownKey) return;
      const id = ++request;
      void this.loadMembers(data, this.readString(data.ownerId)).then((members) => {
        if (id !== request || !isCurrent()) return;
        shownKey = key;
        projectWorkspaceCacheService.save(viewerId, projectId, 'members', members);
        onUpdate(members);
      });
    }, (error) => { if (isCurrent()) onError(error); });
    return () => { active = false; unsubscribe(); };
  }

  public async claimEmailInvites(): Promise<number> {
    const result = await this.membershipMutation({ action: 'claim' });
    return result.claimed === undefined ? 0 : reliabilityDecoder.integer(result.claimed);
  }

  public async respondToInvite(projectId: string, action: 'accept' | 'decline'): Promise<void> {
    await this.membershipMutation({ action, projectId });
  }

  private readonly projectCreations = new Map<string, Promise<string>>();
  public async createProject(input: CreateProjectInput): Promise<string> {
    const ownerId = this.requireUserId();
    const fields = { name: input.name.trim(), description: input.description.trim() };
    if (!fields.name) throw new Error('Project name is required.');

    const identity = JSON.stringify([ownerId, fields.name, fields.description, input.status === 'draft' ? 'draft' : 'active']);
    const existing = this.projectCreations.get(identity);
    if (existing) return await existing;

    const operation = (async () => {
      let pendingProjectId: string | null = null;
      try {
        return await this.createProjectPending(ownerId, input, identity, (projectId) => { pendingProjectId = projectId; });
      } catch (mutationError: unknown) {
        if (pendingProjectId) {
          const alreadyCreated = await getDoc(doc(this.database, 'projects', pendingProjectId)).catch(() => null);
          if (alreadyCreated?.exists()) return pendingProjectId;
        }
        // Projects are created only by the mutateProjectMembership callable (the rules deny direct creates).
        throw mutationError;
      } finally {
        this.projectCreations.delete(identity);
      }
    })();

    this.projectCreations.set(identity, operation);
    const projectId = await operation;
    const extras: ProjectSettingsUpdate = {
      ...(input.color ? { color: input.color } : {}),
      ...(input.dueDate ? { dueDate: input.dueDate } : {}),
      // New projects start active or as a draft (sent with create); later status changes are recorded transitions.
      ...(input.visibility ? { visibility: input.visibility } : {}),
      ...(input.tags && input.tags.length > 0 ? { tags: input.tags } : {}),
    };
    if (Object.keys(extras).length > 0) {
      // Best effort: the project exists either way; these are the extra fields the website's form also sets.
      await this.updateProjectSettings(projectId, extras).catch((error: unknown) => {
        console.warn('[ProjectService.createProject] Error:', error instanceof Error ? error.message : 'extra fields not saved');
      });
    }
    return projectId;
  }

  private async createProjectPending(ownerId: string, input: CreateProjectInput, identity: string, onProjectId: (projectId: string) => void): Promise<string> {
    pageAccessService.assertMutation('/projectManagement');
    await nativeSessionService.ensure(ownerId);
    const fields = { name: input.name.trim(), description: input.description.trim(), ...(input.status === 'draft' ? { status: 'draft' as const } : {}) };
    if (!fields.name) throw new Error('Project name is required.');
    const key = `create-project:${identity}`;
    const previous = await durableWorkService.read(ownerId, 'mutation', key, (value) => {
      const record = reliabilityDecoder.object(value);
      if (typeof record.projectId !== 'string') throw new Error('Saved project creation needs recovery.');
      return { projectId: record.projectId };
    });
    const projectId = previous?.value.projectId ?? await contentDraftService.newId();
    onProjectId(projectId);
    const revision = previous?.revision ?? await durableWorkService.write(ownerId, 'mutation', key, { projectId }, 0);
    nativeSessionService.assertOwner(ownerId);
    await this.membershipMutation({ action: 'create', projectId, fields });
    await durableWorkService.remove(ownerId, 'mutation', key, revision);
    return projectId;
  }

  public async updateProjectSettings(projectId: string, updates: ProjectSettingsUpdate): Promise<void> {
    await nativeSessionService.ensure(this.requireUserId());
    pageAccessService.assertMutation('/projectManagement');
    const projectReference = doc(this.database, 'projects', projectId);
    const { dueDate, name, description, color, visibility, tags } = updates;
    // The website stores a project's due date as endDate (a timestamp); keep the same field.
    const dueDateFields = dueDate === undefined ? {} : { endDate: this.parseCalendarDate(dueDate) };
    // Only the settings fields are written; status changes go through transitionProject.
    await updateDoc(projectReference, {
      ...(name !== undefined ? { name } : {}),
      ...(description !== undefined ? { description } : {}),
      ...(color !== undefined ? { color } : {}),
      ...(visibility !== undefined ? { visibility } : {}),
      ...(tags !== undefined ? { tags } : {}),
      ...dueDateFields,
      updatedAt: serverTimestamp(),
    });
  }

  // One operation ID per intended change, kept until the server gives a definite answer, so a retry after a lost
  // response is applied once instead of failing as "the project changed".
  private readonly transitionOperations = new Map<string, string>();

  /** Pause, resume, complete, archive, restore or reopen (owners and admins; the server checks everything). */
  public async transitionProject(projectId: string, input: ProjectTransitionInput): Promise<void> {
    const userId = this.requireUserId();
    const reason = input.reason?.trim() ?? '';
    // Completing records an outcome report (accepted deliverables plus this summary); other moves send none.
    const outcome = input.toStatus === 'completed' && input.outcome ? {
      summary: input.outcome.summary.trim().slice(0, 2000), beneficiaries: input.outcome.beneficiaries.trim().slice(0, 1000),
      results: input.outcome.results.trim().slice(0, 2000), lessons: input.outcome.lessons.trim().slice(0, 2000),
    } : null;
    const identity = JSON.stringify([userId, projectId, input.expectedStatus, input.toStatus, reason, outcome]);
    const operationId = this.transitionOperations.get(identity) ?? await contentDraftService.newId();
    this.transitionOperations.set(identity, operationId);
    try {
      await this.membershipMutation({ action: 'transition', projectId, operationId, expectedStatus: input.expectedStatus, toStatus: input.toStatus, ...(reason ? { reason } : {}), ...(outcome ? { outcome } : {}) });
      this.transitionOperations.delete(identity);
    } catch (error: unknown) {
      if (this.isDefiniteRefusal(error)) this.transitionOperations.delete(identity);
      throw error;
    }
  }

  /** True when the callable refused because someone else changed the project status first. */
  public isStaleProjectError(error: unknown): boolean {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
    return code === 'functions/aborted' || code === 'aborted';
  }

  private isDefiniteRefusal(error: unknown): boolean {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code).replace(/^functions\//, '') : '';
    return ['aborted', 'invalid-argument', 'failed-precondition', 'permission-denied', 'not-found', 'unauthenticated', 'already-exists'].includes(code);
  }

  /** projects/{id}/activity, newest first, one page at a time (a one-off read, not a listener). */
  public async listActivity(projectId: string, cursor: ProjectActivityCursor | null = null): Promise<ProjectActivityPage> {
    this.requireUserId();
    const activity = collection(this.database, 'projects', projectId, 'activity');
    const page = cursor
      ? query(activity, orderBy('at', 'desc'), startAfter(cursor), limit(PROJECT_ACTIVITY_PAGE_SIZE))
      : query(activity, orderBy('at', 'desc'), limit(PROJECT_ACTIVITY_PAGE_SIZE));
    const snapshot = await getDocs(page);
    const documents = snapshot.docs as QueryDocumentSnapshot[];
    return {
      events: documents.map((document) => this.mapActivity(document.id, document.data())),
      cursor: documents.length === PROJECT_ACTIVITY_PAGE_SIZE ? documents[documents.length - 1] : null,
    };
  }

  /** Tolerant decoding of one activity event: unknown types and missing fields become 'unknown' and ''. */
  public mapActivity(id: string, value: unknown): ProjectActivityEvent {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const subject = source.subject && typeof source.subject === 'object' && !Array.isArray(source.subject) ? source.subject as Record<string, unknown> : {};
    const data = source.data && typeof source.data === 'object' && !Array.isArray(source.data) ? source.data as Record<string, unknown> : {};
    const type: ProjectActivityType = typeof source.type === 'string' && (PROJECT_ACTIVITY_TYPES as readonly string[]).includes(source.type) ? source.type as ProjectActivityType : 'unknown';
    const at = this.readDate(source.at);
    return {
      id, type, actorId: this.readString(source.actorId),
      subjectKind: PROJECT_ACTIVITY_SUBJECTS.find((kind) => kind === subject.kind) ?? 'unknown',
      subjectId: this.readString(subject.id), at: at.getTime() === 0 ? null : at,
      from: this.readString(data.from), to: this.readString(data.to), role: this.readString(data.role), reason: this.readString(data.reason), channel: this.readString(data.channel),
      changed: Array.isArray(data.changed) ? data.changed.filter((entry): entry is string => typeof entry === 'string') : [],
      title: this.readString(data.title), by: this.readString(data.by), selfApproved: data.selfApproved === true,
      kind: this.readString(data.kind), revision: typeof data.revision === 'number' ? data.revision : null, byRole: this.readString(data.byRole),
      shared: typeof data.shared === 'boolean' ? data.shared : null,
      enabled: Array.isArray(data.enabled) ? data.enabled.filter((entry): entry is string => typeof entry === 'string') : [],
      disabled: Array.isArray(data.disabled) ? data.disabled.filter((entry): entry is string => typeof entry === 'string') : [],
      acceptedCount: typeof data.acceptedCount === 'number' ? data.acceptedCount : null,
    };
  }

  /** projects/{id}.communityLink; anything malformed reads as no link. */
  public mapCommunityLink(value: unknown): ProjectCommunityLink | null {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const status = source.status === 'pending' || source.status === 'active' || source.status === 'declined' ? source.status : null;
    const communityId = this.readString(source.communityId);
    if (!status || !communityId) return null;
    return { communityId, communityName: this.readString(source.communityName) || 'Community', status };
  }

  /** Plan tier and automation rules are server-managed (website: mutateProjectMembership "settings"). */
  public async updateProjectPlan(projectId: string, updates: { planTier?: ProjectPlanTier; automationRules?: { [ruleId: string]: boolean } }): Promise<void> {
    await this.membershipMutation({ action: 'settings', projectId, ...updates });
  }

  /** Same classification as the website's useProjectDetails (not-found / permission-denied / network-error). */
  public classifyLoadError(error: unknown): ProjectLoadError {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
    const message = error instanceof Error ? error.message : '';
    if (code === 'not-found' || /not found|no longer available/i.test(message)) return 'not-found';
    if (code === 'permission-denied' || message.includes('permission-denied')) return 'permission-denied';
    if (['unavailable', 'network-error', 'deadline-exceeded', 'reset'].includes(code) || /network|unavailable/i.test(message)) return 'network-error';
    return 'unknown';
  }

  private parseCalendarDate(value: string | null): Date | null {
    const match = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
    return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : null;
  }

  private toCalendarDate(value: unknown): string {
    if (typeof value === 'string') return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : value;
    const date = this.readDate(value);
    if (date.getTime() === 0) return '';
    const pad = (part: number): string => String(part).padStart(2, '0');
    // The website and the project callable store a picked day as UTC midnight (`new Date('YYYY-MM-DD')`); read in the
    // Americas' local time that is the evening before, so take those days in UTC. The app itself stores local noon.
    const isUtcMidnight = date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0;
    if (isUtcMidnight) return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }


  public async deleteProject(projectId: string): Promise<void> {
    await this.membershipMutation({ action: 'delete_project', projectId });
  }

  public async leaveProject(projectId: string): Promise<void> {
    await this.membershipMutation({ action: 'leave', projectId });
  }

  /** Live tasks: the copy on the phone first, then the server's, with this person's unsaved changes on top. */
  public subscribeToTasks(projectId: string, onUpdate: (update: ProjectWorkspacePageUpdate<Task>) => void, onError: (error: Error) => void): () => void {
    const viewerId = this.requireUserId();
    return projectWorkspaceLiveService.tasks({
      viewerId, projectId, onUpdate, onError,
      isCurrent: () => auth.currentUser?.uid === viewerId,
      subscribe: (onSource, onFailure) => this.subscribeWorkspace(projectId, 'tasks',
        (document) => ({ task: this.mapTask(document), deleted: document.get('deleted') === true }),
        (update) => {
          if (update.status === 'loading') onSource(update);
          else onSource({ status: 'ready', entries: update.entries.filter(({ task, deleted }) => !task.archived && !deleted).map(({ task }) => task) });
        }, onFailure),
    });
  }

  private subscribeWorkspace<Entry>(
    projectId: string, collectionName: 'tasks' | 'milestones' | 'taskTemplates',
    decode: (document: QueryDocumentSnapshot) => Entry,
    onUpdate: (update: ProjectWorkspacePageUpdate<Entry>) => void, onError: (error: Error) => void,
  ): () => void {
    const viewerId = this.requireUserId();
    return projectWorkspacePageService.subscribe(collection(this.database, 'projects', projectId, collectionName), decode,
      (update) => { if (auth.currentUser?.uid === viewerId) onUpdate(update); },
      (error) => { if (auth.currentUser?.uid === viewerId) onError(error); });
  }
  public subscribeToProject(projectId: string, onUpdate: (project: ProjectRecord) => void, onError: (error: Error) => void): () => void {
    let active = true;
    let confirmed = false;
    const ownerId = this.requireUserId();
    // The copy on the phone opens the project at once; the server's answer replaces it.
    void projectWorkspaceCacheService.read(ownerId, projectId, 'project').then((saved) => {
      if (!saved || !active || confirmed || auth.currentUser?.uid !== ownerId) return;
      if (!this.getCachedProject(projectId)) this.projectCache.set(projectId, { viewerId: ownerId, project: saved });
      onUpdate(saved);
    });
    const unsubscribe = onSnapshot(doc(this.database, 'projects', projectId), (snapshot) => {
        if (!active) return;
        // Without a connection an empty answer means "not loaded yet", not that the project is gone.
        if (!snapshot.exists() && snapshot.metadata?.fromCache) return;
        confirmed = true;
        try {
          if (!snapshot.exists() || accountLifecycleVisibilityService.isHidden(snapshot.data())) throw new Error('Project access is no longer available.');
          const project = this.mapProject(snapshot as QueryDocumentSnapshot, ownerId);
          this.projectCache.set(project.id, { viewerId: ownerId, project });
          projectWorkspaceCacheService.save(ownerId, projectId, 'project', project);
          onUpdate(project);
        } catch (error: unknown) {
          void projectWorkspaceCacheService.forget(ownerId, projectId);
          onError(error instanceof Error ? error : new Error('Project access changed.'));
        }
      }, (error) => {
        if (!active) return;
        confirmed = true;
        if (this.classifyLoadError(error) === 'permission-denied') void projectWorkspaceCacheService.forget(ownerId, projectId);
        onError(error);
      });
    return () => { active = false; unsubscribe?.(); };
  }

  /** Lightweight directory preview. Project workspaces assemble the complete task and milestone sets separately. */
  public async fetchDirectoryInputs(projectId: string, viewerId: string, today: string): Promise<ProjectDirectoryInputs> {
    if (this.requireUserId() !== viewerId) throw new Error('Project access changed.');
    const tasksRef = collection(this.database, 'projects', projectId, 'tasks');
    const milestonesRef = collection(this.database, 'projects', projectId, 'milestones');
    const [taskPage, milestonePage] = await Promise.all([
      getDocsFromServer(query(tasksRef, orderBy(documentId()), limit(DIRECTORY_TASK_LIMIT + 1))),
      getDocsFromServer(query(milestonesRef, orderBy(documentId()), limit(DIRECTORY_MILESTONE_LIMIT + 1))),
    ]);
    const taskScanCapped = taskPage.size > DIRECTORY_TASK_LIMIT;
    if (this.requireUserId() !== viewerId) throw new Error('Project access changed.');

    // Larger projects get a separate due-date window so overdue tasks outside the first page can still surface.
    const duePage = taskScanCapped ? await getDocsFromServer(query(tasksRef,
      where('dueDate', '>=', EARLIEST_DIRECTORY_DUE_DAY), where('dueDate', '<', today), limit(DIRECTORY_TASK_LIMIT + 1))) : null;
    if (this.requireUserId() !== viewerId) throw new Error('Project access changed.');

    const decodeTasks = (documents: QueryDocumentSnapshot[]) => documents.slice(0, DIRECTORY_TASK_LIMIT)
      .filter((document) => {
        const data = document.data();
        return data.archived !== true && data.deleted !== true;
      })
      .map((document) => this.mapTask(document));
    return {
      tasks: decodeTasks(taskPage.docs),
      overdueCandidates: duePage ? decodeTasks(duePage.docs) : [],
      milestones: milestonePage.docs.slice(0, DIRECTORY_MILESTONE_LIMIT).map((document) => this.mapMilestone(document.id, document.data())),
      taskScanCapped,
      milestoneScanCapped: milestonePage.size > DIRECTORY_MILESTONE_LIMIT,
    };
  }

  public async fetchArchivedTasks(projectId: string, cursor?: string): Promise<{ tasks: ArchivedTaskSummary[]; cursor: string | null }> {
    const viewerId = this.requireUserId();
    const pageSize = 25;
    const read = query(collection(this.database, 'projects', projectId, 'tasks'),
      where('archived', '==', true), orderBy(documentId()), ...(cursor ? [startAfter(cursor)] : []), limit(pageSize + 1));
    const snapshot = await getDocsFromServer(read);
    if (this.requireUserId() !== viewerId) throw new Error('Project access is no longer available.');
    const rows = snapshot.docs.slice(0, pageSize);
    return {
      tasks: rows.filter((entry) => !entry.get('deleted')).map((entry) => ({
        id: entry.id, title: this.readString(entry.get('title')) || 'Untitled task',
        description: this.readString(entry.get('description')), version: this.readNumber(entry.get('version')),
      })),
      cursor: snapshot.size > pageSize ? rows[rows.length - 1].id : null,
    };
  }

  public async restoreTask(projectId: string, taskId: string, expectedVersion: number): Promise<void> {
    pageAccessService.assertMutation('/projectManagement');
    await this.taskMutation(projectId, taskId, { action: 'restore', payload: {} }, expectedVersion);
  }

  public async createTask(projectId: string, input: CreateTaskInput): Promise<string> {
    pageAccessService.assertMutation('/projectManagement');
    const ownerId = this.requireUserId();
    const draft = await contentDraftService.create(ownerId, 'task', { title: input.title, description: input.description ?? '', status: input.status ?? 'todo', priority: input.priority ?? 'medium', assignee: input.assignee ?? ownerId, assignees: input.assignees ?? [input.assignee ?? ownerId], dueDate: input.dueDate ?? null, estimatedTime: input.estimatedTime ?? 1, tags: input.tags ?? [] }, projectId);
    return (await contentDraftService.publish(draft)).destinationId;
  }
  public async updateTaskStatus(projectId: string, taskId: string, status: Status): Promise<void> {
    await this.taskMutation(projectId, taskId, { action: 'update', payload: { status } });
  }
  /** Saves the fields and returns the task's new version. Prefer projectTaskActionService, which shows the change at once. */
  public async updateTask(projectId: string, taskId: string, updates: TaskFieldUpdate, expectedVersion?: number): Promise<number> {
    return await this.taskMutation(projectId, taskId, { action: 'update', payload: updates }, expectedVersion);
  }
  public async deleteTask(projectId: string, taskId: string): Promise<void> {
    await this.taskMutation(projectId, taskId, { action: 'delete', payload: {} });
    await this.clearTimerFor(projectId, taskId);
  }
  public async archiveTask(projectId: string, taskId: string): Promise<number> {
    const version = await this.taskMutation(projectId, taskId, { action: 'archive', payload: {} });
    await this.clearTimerFor(projectId, taskId);
    return version;
  }
  public async addSubTask(projectId: string, taskId: string, title: string, extra: Pick<SubTaskUpdate, 'assignee' | 'dueDate'> = {}): Promise<number> {
    return await this.taskMutation(projectId, taskId, { action: 'add_subtask', payload: { title, ...(extra.assignee ? { assignee: extra.assignee } : {}), ...(extra.dueDate ? { dueDate: extra.dueDate } : {}) } });
  }
  public async updateSubTask(projectId: string, taskId: string, subtaskId: string, updates: SubTaskUpdate): Promise<number> {
    return await this.taskMutation(projectId, taskId, { action: 'update_subtask', payload: { ...updates, subtaskId } });
  }
  public async deleteSubTask(projectId: string, taskId: string, subtaskId: string): Promise<number> {
    return await this.taskMutation(projectId, taskId, { action: 'delete_subtask', payload: { subtaskId } });
  }
  public async addComment(projectId: string, taskId: string, content: string, mentions: string[] = []): Promise<void> {
    await this.taskMutation(projectId, taskId, { action: 'comment', payload: mentions.length ? { content, mentions } : { content } });
  }
  public async editComment(projectId: string, taskId: string, commentId: string, content: string): Promise<void> {
    await this.taskMutation(projectId, taskId, { action: 'edit_comment', payload: { commentId, content } });
  }
  public async deleteComment(projectId: string, taskId: string, commentId: string): Promise<void> {
    await this.taskMutation(projectId, taskId, { action: 'delete_comment', payload: { commentId } });
  }
  public async addTimeEntry(projectId: string, taskId: string, duration: number, description = ''): Promise<void> {
    await this.taskMutation(projectId, taskId, { action: 'time', payload: { duration, description } });
  }

  /** Website ProjectTaskClientService.attach: upload to projects/{p}/tasks/{t}/, then add_attachment. */
  public async addAttachment(projectId: string, taskId: string, file: PickedTaskFile): Promise<void> {
    const attachment = await this.uploadAttachment(projectId, taskId, file);
    await this.taskMutation(projectId, taskId, { action: 'add_attachment', payload: attachment });
  }
  public async deleteAttachment(projectId: string, taskId: string, attachmentId: string): Promise<void> {
    await this.taskMutation(projectId, taskId, { action: 'delete_attachment', payload: { attachmentId } });
  }

  /** A new task id, generated once per form so a retried create is the same operation. */
  public async newTaskId(): Promise<string> {
    return contentDraftService.newId();
  }

  /**
   * Website useProjectDetails.createTask: every TaskCreationModal field, uploaded attachments and subtasks in one
   * mutateProjectTask "create". Applies the "Auto-assign to team lead" automation (rule 1) like the website.
   */
  public async createFullTask(project: ProjectRecord, teamMembers: TeamMember[], taskId: string, fields: FullTaskInput, files: PickedTaskFile[] = [], subTasks: { title: string }[] = [], onUploaded?: (fileName: string) => void): Promise<void> {
    if (!projectPermissions.can(project.role, 'task.create')) throw new Error('Viewers cannot create tasks.');
    const hasAssignee = Boolean(fields.assignee) || fields.assignees.length > 0 || fields.assignedToAll;
    const leadId = hasAssignee ? '' : this.defaultAssignee(project, teamMembers);
    const effective = leadId ? { ...fields, assignee: leadId, assignees: [leadId] } : fields;
    const attachments: FileAttachment[] = [];
    for (const file of files) {
      attachments.push(await this.uploadAttachment(project.id, taskId, file));
      onUploaded?.(file.name);
    }
    const payload: FullTaskInput = { ...effective };
    if (!payload.recurrence) delete payload.recurrence;
    if (!payload.statusId) delete payload.statusId;
    await this.taskMutation(project.id, taskId, { action: 'create', payload: { fields: payload, subTasks, attachments } });
  }

  /**
   * Who gets a task nobody was picked for: the project lead while "auto-assign" (rule 1) is on, '' otherwise.
   * Contributors may assign only themselves (Wave 2), so a task they leave unassigned stays unassigned.
   */
  public defaultAssignee(project: ProjectRecord, teamMembers: readonly TeamMember[]): string {
    if (project.automationRules['1'] === false || !projectPermissions.can(project.role, 'task.assign_any')) return '';
    return project.ownerId || teamMembers.find((member) => member.isOwner || member.role === 'admin' || member.role === 'owner')?.id || '';
  }

  /** Website duplicateTask: same fields, "(copy)" title, back to To Do. */
  public async duplicateTask(project: ProjectRecord, teamMembers: TeamMember[], task: Task): Promise<void> {
    const taskId = await this.newTaskId();
    await this.createFullTask(project, teamMembers, taskId, {
      title: `${task.title} (copy)`.slice(0, 200), description: task.description, status: 'todo', priority: task.priority,
      assignee: task.assignee, assignees: task.assignees ?? (task.assignee ? [task.assignee] : []), assignedToAll: task.assignedToAll === true,
      startDate: task.startDate ?? '', dueDate: task.dueDate, estimatedTime: task.estimatedTime, tags: task.tags,
      dependencies: task.dependencies ?? [], milestoneId: task.milestoneId ?? '', ...(task.recurrence ? { recurrence: task.recurrence } : {}),
    });
  }

  private async uploadAttachment(projectId: string, taskId: string, file: PickedTaskFile): Promise<FileAttachment> {
    return await this.uploadProjectFile(`projects/${projectId}/tasks/${taskId}`, file);
  }

  /**
   * Uploads one picked file (10 MB at most) under a project folder the Storage rules allow: a task's attachments
   * (projects/{p}/tasks/{t}) or a deliverable's evidence (projects/{p}/deliverables/{d}). The server re-checks the
   * folder, size and type before it records the file.
   */
  public async uploadProjectFile(folder: string, file: PickedTaskFile): Promise<FileAttachment> {
    const ownerId = this.requireUserId();
    await nativeSessionService.ensure(ownerId);
    pageAccessService.assertMutation('/projectManagement');
    if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Choose a nonempty attachment up to 10 MB.');
    const id = await contentDraftService.newId();
    const path = projectFilePath(folder, id, file.name);
    const blob = await (await fetch(file.uri)).blob();
    const reference = ref(storage, path);
    await uploadBytes(reference, blob, { contentType: file.mimeType || blob.type || 'application/octet-stream' });
    // Only the path is sent and stored: a download URL's token would bypass the Storage rules (files open through openProjectFile).
    nativeSessionService.assertOwner(ownerId);
    return { id, name: file.name, size: file.size, type: file.mimeType || 'application/octet-stream', url: '', storagePath: path, uploadedBy: ownerId, uploadedAt: new Date().toISOString() };
  }

  /**
   * A short-lived signed link to a task attachment or deliverable evidence file (mutateProjectMembership
   * "project_file_link"); the server rechecks the caller's access every time. Throws a short, readable message.
   */
  public async projectFileLink(projectId: string, target: ProjectFileTarget): Promise<string> {
    try {
      return decodeProjectFileLink(await this.projectAction(null, projectFileRequest(projectId, target))).url;
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      console.error('[ProjectService.projectFileLink] Error:', error instanceof Error ? error.message : error);
      throw new Error(projectFileOpenError(code));
    }
  }

  private async taskMutation(projectId: string, taskId: string, operation: Parameters<typeof nativeTaskService.mutate>[3], expectedVersion?: number): Promise<number> {
    const ownerId = this.requireUserId();
    await nativeSessionService.ensure(ownerId);
    if (expectedVersion === undefined) return await nativeTaskService.mutate(ownerId, projectId, taskId, operation);
    return await nativeTaskService.mutate(ownerId, projectId, taskId, operation, expectedVersion);
  }

  // ── Milestones (server-written: mutateProjectMembership milestone_*) & task templates (direct writes) ──

  public subscribeToMilestones(projectId: string, onUpdate: (update: ProjectWorkspacePageUpdate<Milestone>) => void, onError: (error: Error) => void): () => void {
    const viewerId = this.requireUserId();
    return projectWorkspaceLiveService.milestones({
      viewerId, projectId, onUpdate, onError,
      isCurrent: () => auth.currentUser?.uid === viewerId,
      subscribe: (onSource, onFailure) => this.subscribeWorkspace(projectId, 'milestones',
        (document) => this.mapMilestone(document.id, document.data()), onSource, onFailure),
    });
  }

  /**
   * Creates a milestone through the server (validated, recorded in the project activity) and returns its id, so a new
   * project's starter tasks can be linked to it. The id is chosen here, so a retried create is applied once.
   */
  public async createMilestone(projectId: string, input: { name: string; dueDate?: string; color?: string; description?: string; ownerId?: string }): Promise<string> {
    const name = input.name.trim().slice(0, MILESTONE_NAME_LIMIT);
    if (!name) throw new Error('Milestone title is required');
    const milestoneId = await contentDraftService.newId();
    await this.projectAction(['milestone_create', projectId, milestoneId], {
      action: 'milestone_create', projectId, milestoneId,
      fields: { name, description: (input.description ?? '').trim(), dueDate: input.dueDate || '', color: input.color || 'bg-emerald-500', ownerId: input.ownerId || '' },
    });
    return milestoneId;
  }

  /** Changes only the fields given. The server allows the person who added the milestone and project managers. */
  public async updateMilestone(projectId: string, milestoneId: string, fields: MilestoneFieldUpdate): Promise<void> {
    await this.projectAction(['milestone_update', projectId, milestoneId, fields], { action: 'milestone_update', projectId, milestoneId, fields });
  }

  private mapMilestone(id: string, data: DocumentData): Milestone {
    return {
      id,
      name: this.readString(data.name),
      description: this.readString(data.description) || undefined,
      dueDate: this.toCalendarDate(data.dueDate),
      color: this.readString(data.color) || 'bg-blue-500',
      completed: data.completed === true,
      createdBy: this.readString(data.createdBy),
      ...(this.readString(data.ownerId) ? { ownerId: this.readString(data.ownerId) } : {}),
      sharedWithStakeholders: data.sharedWithStakeholders === true,
    };
  }

  public async setMilestoneCompleted(projectId: string, milestoneId: string, completed: boolean): Promise<void> {
    await this.projectAction(['milestone_complete', projectId, milestoneId, completed], { action: 'milestone_complete', projectId, milestoneId, completed });
  }

  public async deleteMilestone(projectId: string, milestoneId: string): Promise<void> {
    await this.projectAction(['milestone_delete', projectId, milestoneId], { action: 'milestone_delete', projectId, milestoneId });
  }

  // ── Community link (one sponsoring Community; the server checks who may do what) ──

  /** Communities the signed-in manager owns or belongs to. */
  public async communityLinkCandidates(projectId: string): Promise<CommunityLinkCandidate[]> {
    const result = await this.projectAction(null, { action: 'community_link_candidates', projectId });
    const list = Array.isArray(result.communities) ? result.communities : [];
    return list.flatMap((entry: unknown) => {
      if (!entry || typeof entry !== 'object') return [];
      const record = entry as { id?: unknown; title?: unknown; isPrivate?: unknown };
      const id = this.readString(record.id);
      return id ? [{ id, title: this.readString(record.title) || 'Community', isPrivate: record.isPrivate === true }] : [];
    });
  }

  /** Asks a Community to sponsor the project ('active' straight away when the caller is its owner or an admin). */
  public async requestCommunityLink(projectId: string, communityId: string): Promise<CommunityLinkResultStatus> {
    const result = await this.projectAction(['community_link_request', projectId, communityId], { action: 'community_link_request', projectId, communityId });
    return this.readLinkStatus(result.status);
  }

  /** Withdraws a waiting request or removes an approved link. */
  public async removeCommunityLink(projectId: string, communityId: string): Promise<CommunityLinkResultStatus> {
    const result = await this.projectAction(['community_link_remove', projectId, communityId], { action: 'community_link_remove', projectId, communityId });
    return this.readLinkStatus(result.status);
  }

  private readLinkStatus(value: unknown): CommunityLinkResultStatus {
    return value === 'pending' || value === 'active' || value === 'declined' || value === 'ended' ? value : 'none';
  }

  // One operation ID per intended milestone or link change, kept until the server answers definitely.
  private readonly actionOperations = new Map<string, string>();

  /** A milestone or Community-link action on mutateProjectMembership; `identity` null means a read (no operation ID). */
  private async projectAction(identityParts: unknown[] | null, input: { action: string; projectId: string; [key: string]: unknown }): Promise<Record<string, unknown>> {
    const userId = this.requireUserId();
    pageAccessService.assertMutation('/projectManagement');
    await nativeSessionService.ensure(userId);
    const identity = identityParts ? JSON.stringify([userId, ...identityParts]) : null;
    const operationId = identity ? this.actionOperations.get(identity) ?? await contentDraftService.newId() : null;
    if (identity && operationId) this.actionOperations.set(identity, operationId);
    try {
      const { getFunctions, httpsCallable } = await import('@react-native-firebase/functions');
      const result = await httpsCallable(getFunctions(), 'mutateProjectMembership')({ ...input, ...(operationId ? { operationId } : {}) });
      nativeSessionService.assertOwner(userId);
      if (identity) this.actionOperations.delete(identity);
      return reliabilityDecoder.object(result.data) as Record<string, unknown>;
    } catch (error: unknown) {
      if (identity && this.isDefiniteRefusal(error)) this.actionOperations.delete(identity);
      throw error;
    }
  }

  public subscribeToTaskTemplates(projectId: string, onUpdate: (update: ProjectWorkspacePageUpdate<TaskTemplate>) => void, onError: (error: Error) => void): () => void {
    return this.subscribeWorkspace<TaskTemplate>(projectId, 'taskTemplates', (document) => {
        const data = document.data();
        const priority = data.priority === 'low' || data.priority === 'high' || data.priority === 'urgent' ? data.priority : 'medium';
        const readList = (value: unknown): string[] => (Array.isArray(value) ? value.map((entry: unknown) => this.readString(entry)).filter(Boolean) : []);
        const subTasks = Array.isArray(data.subTasks)
          ? data.subTasks.map((entry: unknown) => ({ title: this.readString(entry && typeof entry === 'object' ? (entry as { title?: unknown }).title : '') })).filter((entry: { title: string }) => entry.title)
          : [];
        return {
          id: document.id,
          name: this.readString(data.name),
          description: this.readString(data.description),
          priority,
          assignee: this.readString(data.assignee),
          assignees: readList(data.assignees),
          assignedToAll: data.assignedToAll === true,
          dueDate: this.readString(data.dueDate),
          estimatedTime: this.readNumber(data.estimatedTime),
          tags: readList(data.tags),
          subTasks,
          createdBy: this.readString(data.createdBy),
        };
    }, onUpdate, onError);
  }

  public async saveTaskTemplate(projectId: string, template: TaskTemplateInput): Promise<void> {
    const ownerId = this.requireUserId();
    pageAccessService.assertMutation('/projectManagement');
    await addDoc(collection(this.database, 'projects', projectId, 'taskTemplates'), { ...template, createdBy: ownerId, createdAt: serverTimestamp() });
  }

  public async deleteTaskTemplate(projectId: string, templateId: string): Promise<void> {
    pageAccessService.assertMutation('/projectManagement');
    await deleteDoc(doc(this.database, 'projects', projectId, 'taskTemplates', templateId));
  }

  // ── Task timer (users/{uid}/private/projectTimer, shared with the website; see ProjectTimerRules) ──

  /**
   * The member's running timer. It is private now; a timer an older build left on the public profile
   * (users/{uid}.activeTimer) still shows until the next start or stop clears it.
   */
  public subscribeToActiveTimer(onUpdate: (timer: ActiveTaskTimer | null) => void): () => void {
    const userId = this.requireUserId();
    let privateSource: { ready: boolean; exists: boolean; data: unknown } = { ready: false, exists: false, data: undefined };
    let legacySource: { ready: boolean; value: unknown } = { ready: false, value: undefined };
    const emit = (): void => {
      if (!privateSource.ready || !legacySource.ready) return;
      const timer = projectTimerRules.resolve({ privateExists: privateSource.exists, privateData: privateSource.data, legacy: legacySource.value });
      const startedAt = timer ? this.readDate(timer.startedAt) : null;
      if (!timer || !startedAt || startedAt.getTime() === 0) { onUpdate(null); return; }
      onUpdate({ taskId: timer.taskId, projectId: timer.projectId, startedAt });
    };
    const stopPrivate = onSnapshot(this.timerReference(userId), (snapshot) => {
      privateSource = { ready: true, exists: snapshot.exists(), data: snapshot.data() };
      emit();
    }, () => {
      // Unreadable (for example before the rules allowing it are live): fall back to the legacy field.
      privateSource = { ready: true, exists: false, data: undefined };
      emit();
    });
    const stopLegacy = onSnapshot(doc(this.database, 'users', userId), (snapshot) => {
      legacySource = { ready: true, value: snapshot.data()?.activeTimer };
      emit();
    }, () => {
      legacySource = { ready: true, value: undefined };
      emit();
    });
    return () => { stopPrivate(); stopLegacy(); };
  }

  /** Website startTimer: persist the timer and move a To Do task to In Progress. */
  public async startTimer(projectId: string, task: Task): Promise<void> {
    const userId = this.requireUserId();
    pageAccessService.assertMutation('/projectManagement');
    await setDoc(this.timerReference(userId), { taskId: task.id, projectId, startedAt: serverTimestamp() });
    await this.clearLegacyTimer(userId);
    if (task.status === 'todo') await this.updateTaskStatus(projectId, task.id, 'in-progress');
  }

  /** Website stopTimer: log the elapsed whole minutes as "Timer session" and clear the timer. */
  public async stopTimer(projectId: string, taskId: string, startedAt: Date | null): Promise<number> {
    const userId = this.requireUserId();
    const minutes = startedAt ? Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 60000)) : 0;
    if (minutes > 0) await this.addTimeEntry(projectId, taskId, Math.min(minutes, 1440), 'Timer session');
    await deleteDoc(this.timerReference(userId));
    await this.clearLegacyTimer(userId);
    return minutes;
  }

  /** Stops the timer without logging time when its task is archived or deleted. */
  private async clearTimerFor(projectId: string, taskId: string): Promise<void> {
    const userId = this.requireUserId();
    const [stored, profile] = await Promise.all([
      getDoc(this.timerReference(userId)).catch(() => null),
      getDoc(doc(this.database, 'users', userId)).catch(() => null),
    ]);
    const timer = projectTimerRules.resolve({ privateExists: Boolean(stored?.exists()), privateData: stored?.data(), legacy: profile?.data()?.activeTimer });
    if (timer?.taskId !== taskId || timer.projectId !== projectId) return;
    await deleteDoc(this.timerReference(userId)).catch(() => undefined);
    await this.clearLegacyTimer(userId).catch(() => undefined);
  }

  private timerReference(userId: string) {
    return doc(this.database, 'users', userId, 'private', PROJECT_TIMER_DOCUMENT);
  }

  /** Removes the legacy public-profile timer, if it is still there. */
  private async clearLegacyTimer(userId: string): Promise<void> {
    const profile = await getDoc(doc(this.database, 'users', userId)).catch(() => null);
    if (profile && projectTimerRules.hasLegacy(profile.data()?.activeTimer)) {
      await setDoc(doc(this.database, 'users', userId), { activeTimer: deleteField() }, { merge: true });
    }
  }

  public async inviteMember(projectId: string, emailOrUserId: string, role: ProjectRole): Promise<void> {
    await this.membershipMutation({ action: 'invite', projectId, recipient: emailOrUserId.trim(), role });
  }

  public async cancelInvite(projectId: string, targetUserId: string): Promise<void> {
    await this.membershipMutation({ action: 'cancel', projectId, targetId: targetUserId });
  }

  public async resendInvite(projectId: string, targetUserId: string): Promise<void> {
    await this.membershipMutation({ action: 'resend', projectId, targetId: targetUserId });
  }

  /**
   * True for a pending invitation that came by email and is past its expiry (`inviteExpiresAt`, written by the server):
   * the same rule as `projectInviteExpired` in firestore.rules (ProjectInviteExpiryRules, shared with the website).
   * Invitations by account and accepted members never expire.
   */
  public isInviteExpired(member: { membershipStatus?: unknown; inviteExpiresAt?: unknown } | undefined, nowMs = Date.now()): boolean {
    return projectInviteExpiryRules.expired(member, nowMs);
  }

  /** A project's email invitations, pending and expired (owners and admins only; the server refuses anyone else). */
  public async listEmailInvites(projectId: string): Promise<ProjectEmailInvitation[]> {
    const result = await this.membershipMutation({ action: 'email_invites', projectId });
    const invitations = Array.isArray(result.invitations) ? result.invitations : [];
    return invitations.flatMap((entry: unknown): ProjectEmailInvitation[] => {
      const invitation = reliabilityDecoder.object(entry);
      const id = this.readString(invitation.id); const email = this.readString(invitation.email);
      if (!id || !email) return [];
      const role = projectPermissions.isAssignableRole(invitation.role) ? invitation.role : 'member';
      return [{ id, email, role, status: invitation.status === 'expired' ? 'expired' : 'pending', expiresAt: this.readString(invitation.expiresAt) }];
    });
  }

  /** Sends an email invitation again: a new 14-day invitation that counts toward the hourly invite limits. */
  public async resendEmailInvite(projectId: string, invitation: ProjectEmailInvitation): Promise<void> {
    await this.inviteMember(projectId, invitation.email, invitation.role);
  }

  /** The address can no longer join with the invitation it was sent. */
  public async cancelEmailInvite(projectId: string, invitationId: string): Promise<void> {
    await this.membershipMutation({ action: 'email_invite_cancel', projectId, invitationId });
  }

  public async changeMemberRole(projectId: string, targetUserId: string, role: ProjectRole): Promise<void> {
    await this.membershipMutation({ action: 'role', projectId, targetId: targetUserId, role });
  }

  public async removeMember(projectId: string, targetUserId: string): Promise<void> {
    await this.membershipMutation({ action: 'remove', projectId, targetId: targetUserId });
  }

  public async transferOwnership(projectId: string, newOwnerId: string): Promise<void> {
    await this.membershipMutation({ action: 'transfer', projectId, targetId: newOwnerId });
  }
  private async membershipMutation(input: { action: 'claim' | 'email_invites' | 'email_invite_cancel' | 'accept' | 'decline' | 'invite' | 'cancel' | 'resend' | 'role' | 'remove' | 'leave' | 'transfer' | 'create' | 'delete_project' | 'settings' | 'transition'; fields?: { name: string; description: string; status?: 'active' | 'draft' }; projectId?: string; targetId?: string; invitationId?: string; recipient?: string; role?: ProjectRole; planTier?: ProjectPlanTier; automationRules?: { [ruleId: string]: boolean }; operationId?: string; expectedStatus?: ProjectStatus; toStatus?: ProjectStatus; reason?: string; outcome?: ProjectOutcomeInput }): Promise<{ claimed?: unknown; invitations?: unknown }> {
    pageAccessService.assertMutation('/projectManagement');
    const ownerId = this.requireUserId();
    await nativeSessionService.ensure(ownerId);
    const { getFunctions, httpsCallable } = await import('@react-native-firebase/functions');
    const result = await httpsCallable(getFunctions(), 'mutateProjectMembership')(input);
    nativeSessionService.assertOwner(ownerId);
    return reliabilityDecoder.object(result.data);
  }

  private mapTask(snapshot: QueryDocumentSnapshot | DocumentData): Task {
    const data = (typeof snapshot.data === 'function' ? snapshot.data() : snapshot) as Record<string, unknown>;
    return {
      id: snapshot.id || this.readString(data.id),
      title: this.readString(data.title) || 'Untitled task',
      description: this.readString(data.description),
      status: projectTaskStatusRules.read(data.status),
      ...(this.readString(data.statusId) ? { statusId: this.readString(data.statusId) } : {}),
      ...(typeof data.order === 'number' && Number.isFinite(data.order) ? { order: data.order } : {}),
      completedAt: this.readIsoTime(data.completedAt),
      priority: data.priority === 'urgent' || data.priority === 'high' || data.priority === 'low' ? data.priority : 'medium',
      assignee: this.readString(data.assignee),
      assignees: Array.isArray(data.assignees) ? data.assignees.map((id) => this.readString(id)).filter(Boolean) : [],
      assignedToAll: data.assignedToAll === true,
      createdBy: this.readString(data.createdBy),
      startDate: this.toCalendarDate(data.startDate),
      dueDate: this.toCalendarDate(data.dueDate),
      milestoneId: this.readString(data.milestoneId),
      dependencies: Array.isArray(data.dependencies) ? data.dependencies.map((id) => this.readString(id)).filter(Boolean) : [],
      recurrence: this.readRecurrence(data.recurrence),
      version: this.readNumber(data.version),
      createdAt: this.readIsoTime(data.createdAt) ?? '',
      updatedAt: this.readString(data.updatedAt),
      subTasks: this.mapSubTasks(data.subTasks),
      comments: Array.isArray(data.comments) ? (data.comments as Comment[]).map((comment) => ({ ...comment, author: comment.userId || comment.author })) : [],
      attachments: Array.isArray(data.attachments) ? (data.attachments as FileAttachment[]) : [],
      timeEntries: Array.isArray(data.timeEntries) ? (data.timeEntries as TimeEntry[]) : [],
      estimatedTime: this.readNumber(data.estimatedTime, 1),
      tags: Array.isArray(data.tags) ? data.tags.map((tag) => this.readString(tag)).filter(Boolean) : [],
      progress: this.readNumber(data.progress, 0),
      archived: data.archived === true,
      ...(typeof data.commentCount === 'number' && Number.isSafeInteger(data.commentCount) && data.commentCount >= 0 ? { commentCount: data.commentCount } : {}),
      auditLog: Array.isArray(data.auditLog) ? data.auditLog.flatMap((entry): TaskAuditLogEntry[] => {
        if (!entry || typeof entry !== 'object') return [];
        const record = entry as Record<string, unknown>;
        const timestamp = this.readString(record.timestamp);
        if (!timestamp) return [];
        return [{ id: this.readString(record.id) || timestamp, action: this.readString(record.action), detail: this.readString(record.detail), userId: this.readString(record.userId), timestamp, ...readAuditChange(record) }];
      }) : [],
      schedule: data.schedule && typeof data.schedule === 'object' && !Array.isArray(data.schedule) ? projectScheduleRules.read(data.schedule) : null,
    };
  }

  private mapSubTasks(value: unknown): SubTask[] {
    if (!Array.isArray(value)) return [];
    return value.flatMap((entry): SubTask[] => {
      if (!entry || typeof entry !== 'object') return [];
      const item = entry as { [key: string]: unknown };
      const id = this.readString(item.id);
      if (!id) return [];
      const assignee = this.readString(item.assignee);
      const dueDate = this.toCalendarDate(item.dueDate);
      return [{ id, title: this.readString(item.title), completed: item.completed === true, createdAt: this.readString(item.createdAt), ...(assignee ? { assignee } : {}), ...(dueDate ? { dueDate } : {}) }];
    });
  }

  /** An ISO time, whether it was stored as text or as a Firestore timestamp; null when there is none. */
  private readIsoTime(value: unknown): string | null {
    if (typeof value === 'string') return value || null;
    const date = this.readDate(value);
    return date.getTime() === 0 ? null : date.toISOString();
  }

  private readRecurrence(value: unknown): RecurrenceRule | null {
    if (!value || typeof value !== 'object') return null;
    const rule = value as Record<string, unknown>;
    const frequency = rule.frequency === 'daily' || rule.frequency === 'weekly' || rule.frequency === 'monthly' || rule.frequency === 'yearly' ? rule.frequency : null;
    if (!frequency) return null;
    const endMode = rule.endMode === 'date' || rule.endMode === 'count' ? rule.endMode : 'never';
    return {
      frequency,
      interval: Math.max(1, this.readNumber(rule.interval, 1)),
      endMode,
      ...(typeof rule.endDate === 'string' ? { endDate: rule.endDate } : {}),
      ...(typeof rule.endCount === 'number' ? { endCount: rule.endCount } : {}),
    };
  }

  private readAutomationRules(value: unknown): { [ruleId: string]: boolean } {
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'));
  }

  private requireUserId(): string {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('You must be signed in to use projects.');
    return userId;
  }

  private mapProject(snapshot: QueryDocumentSnapshot, userId: string): ProjectRecord {
    const data = snapshot.data() as ProjectDocument;
    const membership = data.teamMembers?.[userId];
    const ownerId = this.readString(data.ownerId);
    const role = ownerId === userId ? 'owner' : this.readRole(membership?.role);
    const teamMemberValues = Object.values(data.teamMembers ?? {});
    const inviteExpiresAtMs = ownerId === userId ? null : projectInviteExpiryRules.pendingExpiryMs(membership);
    return {
      id: snapshot.id,
      ...(inviteExpiresAtMs === null ? {} : { inviteExpiresAtMs }),
      name: this.readString(data.name) || 'Untitled project',
      description: this.readString(data.description),
      ownerId,
      ownerName: this.readString(data.ownerName),
      status: this.readStatus(data.status),
      role,
      isOwner: ownerId === userId,
      membershipStatus: ownerId === userId ? 'accepted' : this.readMembershipStatus(membership?.membershipStatus, false),
      invitedByName: this.readString(membership?.invitedByName) || undefined,
      totalTasks: this.readNumber(data.totalTasks),
      completedTasks: this.readNumber(data.completedTasks),
      teamMembers: teamMemberValues.filter((member) => member.membershipStatus !== 'pending').length,
      progress: this.readNumber(data.progress),
      color: this.readString(data.color) || 'bg-emerald-500',
      updatedAt: this.readDate(data.updatedAt),
      createdAt: this.readDate(data.createdAt ?? data.updatedAt),
      dueDate: this.toCalendarDate(data.endDate) || this.toCalendarDate(data.dueDate) || null,
      planTier: data.planTier === 'premium' ? 'premium' : 'free',
      automationRules: this.readAutomationRules(data.automationRules),
      visibility: data.visibility === 'public' ? 'public' : 'private',
      tags: Array.isArray(data.tags) ? data.tags.map((tag) => this.readString(tag)).filter(Boolean) : [],
      memberUids: data.memberUids ?? [],
      statusChangedAt: this.readDate(data.statusChangedAt).getTime() === 0 ? null : this.readDate(data.statusChangedAt),
      statusChangedBy: this.readString(data.statusChangedBy),
      communityLink: this.mapCommunityLink(data.communityLink),
      modules: projectModuleRules.read(data.modules),
      latestOutcomeId: this.readString(data.latestOutcomeId),
      context: data.context === 'personal' || data.context === 'organization' || data.context === 'public' ? data.context : data.visibility === 'public' ? 'public' : 'personal',
      organizationName: data.context === 'organization' ? this.readString(data.organizationName).slice(0, 120) : '',
      workflow: readWorkflow(data.workflow),
    };
  }

  private async resolveUserName(userId: string): Promise<string> {
    try {
      const userDocument = await getDoc(doc(this.database, 'users', userId));
      const userData = userDocument.data();
      const fullName = [this.readString(userData?.firstName), this.readString(userData?.lastName)].filter(Boolean).join(' ');
      return this.readString(userData?.displayName)
        || fullName
        || this.readString(userData?.userName)
        || 'Project owner';
    } catch {
      return 'Project owner';
    }
  }

  private async resolveUserProfile(userId: string): Promise<MemberProfile> {
    const known = this.memberProfiles.get(userId);
    if (known && Date.now() - known.loadedAt < MEMBER_PROFILE_FRESH_MS) return known.profile;
    try {
      const userData = (await getDoc(doc(this.database, 'users', userId))).data();
      const fullName = [this.readString(userData?.firstName), this.readString(userData?.lastName)].filter(Boolean).join(' ');
      const profile: MemberProfile = {
        name: this.readString(userData?.displayName) || fullName || this.readString(userData?.userName) || 'User',
        userName: this.readString(userData?.userName),
        // Other members' emails are private (users/{uid}/private/profile).
        email: '',
        avatar: this.readString(userData?.profileImage) || this.readString(userData?.avatar) || '',
      };
      if (userData) this.memberProfiles.set(userId, { loadedAt: Date.now(), profile });
      return profile;
    } catch {
      return known?.profile ?? { name: 'User', userName: '', email: '', avatar: '' };
    }
  }

  private isProjectHidden(value: unknown): boolean {
    if (accountLifecycleVisibilityService.isHidden(value)) return true;
    const project = reliabilityDecoder.object(value);
    return project.isDeleted === true || project.status === 'deleted';
  }

  private readString(value: unknown, fallback = ''): string {
    return typeof value === 'string' ? value : fallback;
  }

  private readNumber(value: unknown, fallback = 0): number {
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  }

  private readDate(value: unknown): Date {
    if (value instanceof Date) return value;
    if (value && typeof value === 'object' && 'toDate' in value) {
      const toDate = (value as { toDate?: unknown }).toDate;
      if (typeof toDate === 'function') return toDate.call(value) as Date;
    }
    return new Date(0);
  }

  /** An unknown stored role never grants more than read access (same as the website). */
  private readRole(value: unknown): ProjectRole {
    return projectPermissions.isRole(value) ? value : 'viewer';
  }

  /** An unknown status reads as archived, which every screen treats as read-only (same as the website). */
  private readStatus(value: unknown): ProjectStatus {
    // Wave 2: the legacy 'on-hold' reads as 'paused' (ProjectLifecycleRules.read).
    return projectLifecycleRules.read(value) ?? 'archived';
  }

  /** An entry saved without a status is accepted for the owner and a pending invitation for anyone else (server rule). */
  private readMembershipStatus(value: unknown, isOwner: boolean): ProjectMembershipStatus {
    if (value === 'accepted' || value === 'pending') return value;
    return isOwner ? 'accepted' : 'pending';
  }
}

export const projectService = ProjectService.getInstance();
