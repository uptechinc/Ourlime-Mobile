/*
 * Pure rules for the course owner's Round 3 tools in the app (no Firebase imports, so bun tests load them directly):
 * the capstone criterion (flag `capstones`), assignment groups (flag `groupAssignmentProjects`) and offline licence
 * terms (flag `mediaLicences`). They mirror the server's own checks in functions/src/CourseCapstoneRules.ts,
 * GroupAssignmentProjectRules.ts and CourseMediaLicenceRules.ts so the app can explain a problem before sending; the
 * server still decides and its messages are shown when it refuses.
 */

// ── Capstone criterion ──

export const CAPSTONE_TITLE_MAX = 120;
export const CAPSTONE_DESCRIPTION_MAX = 1000;
export const CAPSTONE_DEFAULT_TITLE = 'A verified project outcome';

export type CapstoneCriterionDraft = { required: boolean; title: string; description: string };
type CriterionSource = { required: boolean; title: string; description: string } | null | undefined;

/** The editor's starting values: the saved criterion, or "not required" with the default title. */
export function capstoneCriterionDraft(criterion: CriterionSource): CapstoneCriterionDraft {
  return { required: criterion?.required === true, title: criterion?.title || CAPSTONE_DEFAULT_TITLE, description: criterion?.description ?? '' };
}

/** Why the criterion cannot be saved (the server's wording), or null. */
export function capstoneCriterionProblem(draft: CapstoneCriterionDraft): string | null {
  const title = draft.title.trim();
  if (!title || title.length > CAPSTONE_TITLE_MAX) return 'Give the capstone a title (up to 120 characters).';
  if (draft.description.trim().length > CAPSTONE_DESCRIPTION_MAX) return 'Keep the description under 1000 characters.';
  return null;
}

/** Whether the draft differs from what is saved (so Save is only offered for a real change). */
export function capstoneCriterionChanged(draft: CapstoneCriterionDraft, criterion: CriterionSource): boolean {
  const saved = capstoneCriterionDraft(criterion);
  return draft.required !== saved.required || draft.title.trim() !== saved.title.trim() || draft.description.trim() !== saved.description.trim();
}

// ── Assignment groups ──

export const GROUP_MIN_MEMBERS = 2;
export const GROUP_MAX_MEMBERS = 8;
export const GROUP_LIMIT = 50;
export const GROUP_NAME_MAX = 80;

export type GroupMemberProjectState = 'owner' | 'accepted' | 'invited' | 'none';
export type DecodedAssignmentGroup = {
  groupId: string;
  courseId: string;
  lessonId: string;
  name: string;
  cohortId: string;
  members: { userId: string; name: string; inProject: GroupMemberProjectState }[];
  projectId: string;
  /** The group had a project that was deleted in eProjects (the decoder gives false for servers before this field). */
  projectDeleted?: boolean;
  updatedAt: string | null;
};
export type GroupRosterLearner = { userId: string; displayName: string; cohortId: string; enrollmentStatus: string };
export type GroupDraft = { groupId: string; name: string; memberIds: string[]; isNew: boolean };
export type GroupLearnerNote = '' | 'in another group' | 'other class' | 'group is full';
export type GroupLearnerOption = { userId: string; name: string; checked: boolean; disabled: boolean; note: GroupLearnerNote };

type Source = { [key: string]: unknown };
const record = (value: unknown): Source => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : {});
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const PROJECT_STATES: readonly GroupMemberProjectState[] = ['owner', 'accepted', 'invited', 'none'];

/** One group from the server (assignment_groups, save_assignment_group, my_assignment_group), or null when unusable. */
export function decodeAssignmentGroup(value: unknown): DecodedAssignmentGroup | null {
  const source = record(value);
  const groupId = text(source.groupId);
  if (!groupId) return null;
  const members = (Array.isArray(source.members) ? source.members : []).flatMap((entry) => {
    const member = record(entry);
    const userId = text(member.userId);
    if (!userId) return [];
    const inProject = PROJECT_STATES.find((state) => state === member.inProject) ?? 'none';
    return [{ userId, name: text(member.name) || 'Learner', inProject }];
  });
  return {
    groupId, courseId: text(source.courseId), lessonId: text(source.lessonId), name: text(source.name) || 'Group', cohortId: text(source.cohortId),
    members, projectId: text(source.projectId), projectDeleted: source.projectDeleted === true, updatedAt: text(source.updatedAt) || null,
  };
}

type GroupProjectFacts = { projectId: string; projectDeleted?: boolean };

/** Whether the owner may remove the group: it has no project, or its project was deleted (the server checks again). */
export function canRemoveGroup(group: GroupProjectFacts): boolean {
  return !group.projectId;
}

/** The line on the owner's group card about the group's project. */
export function groupProjectNote(group: GroupProjectFacts): string {
  if (group.projectDeleted === true) return 'Its project was deleted in eProjects. Remove this group, then make a new one so these learners can start a new project.';
  return group.projectId ? 'Has a shared planning project.' : 'No project yet: any member can create it.';
}

/** The explanation in the remove confirmation. */
export function groupRemovalMessage(group: GroupProjectFacts): string {
  if (group.projectDeleted === true) return 'This group\'s project was deleted in eProjects, so the group can be removed. The learners can then be put into new groups, and nothing they handed in changes.';
  return 'This group has no project yet. The learners can be put into new groups, and nothing they handed in changes.';
}

export function decodeAssignmentGroups(value: unknown): DecodedAssignmentGroup[] {
  return (Array.isArray(value) ? value : []).flatMap((entry) => { const group = decodeAssignmentGroup(entry); return group ? [group] : []; });
}

/** Learners who can be grouped: an active or finished enrollment (as the website's group editor). */
export function groupableLearners<Learner extends GroupRosterLearner>(roster: readonly Learner[]): Learner[] {
  return roster.filter((learner) => learner.enrollmentStatus === 'active' || learner.enrollmentStatus === 'completed');
}

/** A new group with an id the server accepts (`[A-Za-z0-9_-]{1,40}`), unused by the existing groups. */
export function newGroupDraft(groups: readonly { groupId: string }[], nowMs: number): GroupDraft {
  const used = new Set(groups.map((group) => group.groupId));
  let suffix = 0;
  let groupId = `g${Math.max(0, Math.floor(nowMs)).toString(36)}`;
  while (used.has(groupId)) groupId = `g${Math.max(0, Math.floor(nowMs)).toString(36)}${(suffix += 1).toString(36)}`;
  return { groupId, name: `Group ${groups.length + 1}`, memberIds: [], isNew: true };
}

export function editGroupDraft(group: DecodedAssignmentGroup | { groupId: string; name: string; members: { userId: string }[] }): GroupDraft {
  return { groupId: group.groupId, name: group.name, memberIds: group.members.map((member) => member.userId), isNew: false };
}

/** The class of the draft's first chosen learner, which every other member must share; null while nobody is chosen. */
export function draftCohort(draft: GroupDraft, roster: readonly GroupRosterLearner[]): string | null {
  const first = draft.memberIds[0];
  if (!first) return null;
  return roster.find((learner) => learner.userId === first)?.cohortId ?? null;
}

/** Each roster learner as a choice in the draft: chosen, or why they cannot be added (another group, class, full). */
export function groupLearnerOptions(roster: readonly GroupRosterLearner[], groups: readonly DecodedAssignmentGroup[], draft: GroupDraft): GroupLearnerOption[] {
  const taken = new Set(groups.filter((group) => group.groupId !== draft.groupId).flatMap((group) => group.members.map((member) => member.userId)));
  const cohort = draftCohort(draft, roster);
  return roster.map((learner) => {
    const checked = draft.memberIds.includes(learner.userId);
    const note: GroupLearnerNote = checked ? ''
      : taken.has(learner.userId) ? 'in another group'
        : cohort !== null && learner.cohortId !== cohort ? 'other class'
          : draft.memberIds.length >= GROUP_MAX_MEMBERS ? 'group is full' : '';
    return { userId: learner.userId, name: learner.displayName || 'Learner', checked, disabled: note !== '', note };
  });
}

/** Adds or takes out one learner (adding never goes past the maximum). */
export function toggleGroupMember(draft: GroupDraft, userId: string): GroupDraft {
  if (draft.memberIds.includes(userId)) return { ...draft, memberIds: draft.memberIds.filter((id) => id !== userId) };
  if (draft.memberIds.length >= GROUP_MAX_MEMBERS) return draft;
  return { ...draft, memberIds: [...draft.memberIds, userId] };
}

/** Why the draft cannot be saved (the server's wording where it has one), or null. */
export function groupDraftProblem(draft: GroupDraft, roster: readonly GroupRosterLearner[]): string | null {
  const name = draft.name.trim().replace(/\s+/g, ' ');
  if (!name || name.length > GROUP_NAME_MAX) return 'Give the group a name (up to 80 characters).';
  if (new Set(draft.memberIds).size !== draft.memberIds.length) return 'A learner is listed twice.';
  if (draft.memberIds.length < GROUP_MIN_MEMBERS || draft.memberIds.length > GROUP_MAX_MEMBERS) return 'A group has 2 to 8 learners.';
  const cohorts = new Set(draft.memberIds.map((id) => roster.find((learner) => learner.userId === id)?.cohortId ?? ''));
  if (cohorts.size > 1) return 'Every member must be in the same class.';
  return null;
}

// ── Callable errors ──

/** The callable error code without the SDK prefix ("functions/permission-denied" → "permission-denied"). */
export function callableCode(error: unknown): string {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : '';
  return code.replace(/^functions\//, '');
}

const PEOPLE_CODES = new Set(['failed-precondition', 'invalid-argument', 'permission-denied', 'not-found', 'already-exists', 'resource-exhausted']);

/** The server's message (written for people) for a refusal, or the fallback for anything else. */
export function ownerToolMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message.replace(/^[A-Za-z-]+\/[a-z-]+:?\s*/, '').trim() : '';
  return PEOPLE_CODES.has(callableCode(error)) && message && message.length < 300 && !/^internal$/i.test(message) ? message : fallback;
}

// ── Offline licence terms ──

export const LICENCE_LABEL_MAX = 80;
export const LICENCE_NOTES_MAX = 500;
export const LICENCE_MAX_DEVICES = 5;
export const LICENCE_MAX_DAYS = 30;

export type OfflineTermsValues = { label: string; notes: string; maxDevices: number; durationDays: number };
export type OfflineTermsDraft = { label: string; notes: string; maxDevices: string; durationDays: string };
export type OfflineTermsField = keyof OfflineTermsDraft;
export type OfflineTermsResult = { ok: true; terms: OfflineTermsValues } | { ok: false; field: OfflineTermsField; error: string };

export function offlineTermsDraft(terms: OfflineTermsValues): OfflineTermsDraft {
  return { label: terms.label, notes: terms.notes, maxDevices: String(terms.maxDevices), durationDays: String(terms.durationDays) };
}

const wholeNumber = (value: string, maximum: number): number | null => {
  const trimmed = value.trim();
  if (!/^\d{1,3}$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return parsed >= 1 && parsed <= maximum ? parsed : null;
};

/** The terms to send, or the first field that is wrong with the server's wording. An empty name becomes "Course licence". */
export function parseOfflineTermsDraft(draft: OfflineTermsDraft): OfflineTermsResult {
  const label = draft.label.trim();
  const notes = draft.notes.trim();
  if (label.length > LICENCE_LABEL_MAX) return { ok: false, field: 'label', error: 'The licence name can be at most 80 characters.' };
  if (notes.length > LICENCE_NOTES_MAX) return { ok: false, field: 'notes', error: 'The licence notes can be at most 500 characters.' };
  const maxDevices = wholeNumber(draft.maxDevices, LICENCE_MAX_DEVICES);
  if (maxDevices === null) return { ok: false, field: 'maxDevices', error: 'Devices per learner must be a whole number from 1 to 5.' };
  const durationDays = wholeNumber(draft.durationDays, LICENCE_MAX_DAYS);
  if (durationDays === null) return { ok: false, field: 'durationDays', error: 'Licence days must be a whole number from 1 to 30.' };
  return { ok: true, terms: { label: label || 'Course licence', notes, maxDevices, durationDays } };
}

/** Whether the parsed terms differ from the saved ones. */
export function offlineTermsChanged(next: OfflineTermsValues, saved: OfflineTermsValues): boolean {
  return next.label !== saved.label || next.notes !== saved.notes || next.maxDevices !== saved.maxDevices || next.durationDays !== saved.durationDays;
}
