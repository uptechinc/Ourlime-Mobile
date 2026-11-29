import { describe, expect, test } from 'bun:test';

const {
  callableCode, canRemoveGroup, capstoneCriterionChanged, capstoneCriterionDraft, capstoneCriterionProblem, decodeAssignmentGroup, decodeAssignmentGroups,
  draftCohort, editGroupDraft, groupableLearners, groupDraftProblem, groupLearnerOptions, groupProjectNote, groupRemovalMessage, newGroupDraft, offlineTermsChanged, offlineTermsDraft,
  ownerToolMessage, parseOfflineTermsDraft, toggleGroupMember,
} = await import('./LearningOwnerToolRules.ts');

const callableError = (code, message) => Object.assign(new Error(message), { code });

describe('capstone criterion', () => {
  test('draft starts from the saved criterion or the default title', () => {
    expect(capstoneCriterionDraft(null)).toEqual({ required: false, title: 'A verified project outcome', description: '' });
    expect(capstoneCriterionDraft({ required: true, title: 'Ship it', description: 'A shipped project' })).toEqual({ required: true, title: 'Ship it', description: 'A shipped project' });
  });

  test('problems use the server wording', () => {
    expect(capstoneCriterionProblem({ required: true, title: '  ', description: '' })).toBe('Give the capstone a title (up to 120 characters).');
    expect(capstoneCriterionProblem({ required: true, title: 'x'.repeat(121), description: '' })).toMatch(/120/);
    expect(capstoneCriterionProblem({ required: true, title: 'Ok', description: 'y'.repeat(1001) })).toMatch(/1000/);
    expect(capstoneCriterionProblem({ required: false, title: 'Ok', description: 'y'.repeat(1000) })).toBeNull();
  });

  test('changes are detected after trimming', () => {
    const saved = { required: true, title: 'Ship it', description: '' };
    expect(capstoneCriterionChanged({ required: true, title: ' Ship it ', description: ' ' }, saved)).toBe(false);
    expect(capstoneCriterionChanged({ required: false, title: 'Ship it', description: '' }, saved)).toBe(true);
    expect(capstoneCriterionChanged(capstoneCriterionDraft(null), null)).toBe(false);
  });
});

describe('assignment groups', () => {
  const roster = [
    { userId: 'a', displayName: 'Ann', cohortId: 'k1', enrollmentStatus: 'active' },
    { userId: 'b', displayName: 'Ben', cohortId: 'k1', enrollmentStatus: 'completed' },
    { userId: 'c', displayName: 'Cal', cohortId: 'k2', enrollmentStatus: 'active' },
    { userId: 'd', displayName: 'Dee', cohortId: 'k1', enrollmentStatus: 'active' },
    { userId: 'e', displayName: 'Eve', cohortId: 'k1', enrollmentStatus: 'dropped' },
  ];
  const groups = [{ groupId: 'g1', courseId: 'c1', lessonId: 'l1', name: 'Group 1', cohortId: 'k1', members: [{ userId: 'd', name: 'Dee', inProject: 'none' }], projectId: '', updatedAt: null }];

  test('decoding drops unusable entries and defaults unknown states', () => {
    expect(decodeAssignmentGroup(null)).toBeNull();
    expect(decodeAssignmentGroup({ name: 'No id' })).toBeNull();
    const group = decodeAssignmentGroup({ groupId: 'g1', members: [{ userId: 'a', inProject: 'weird' }, { name: 'no id' }], projectId: 5 });
    expect(group.members).toEqual([{ userId: 'a', name: 'Learner', inProject: 'none' }]);
    expect(group.projectId).toBe('');
    expect(group.name).toBe('Group');
    expect(decodeAssignmentGroups([{ groupId: 'x' }, 'junk', null]).map((entry) => entry.groupId)).toEqual(['x']);
    expect(decodeAssignmentGroups(undefined)).toEqual([]);
  });

  test('a group whose project was deleted says so and can be removed; one with a project cannot', () => {
    expect(decodeAssignmentGroup({ groupId: 'g1' }).projectDeleted).toBe(false);
    expect(decodeAssignmentGroup({ groupId: 'g1', projectDeleted: 'yes' }).projectDeleted).toBe(false);
    const deleted = decodeAssignmentGroup({ groupId: 'g1', projectId: '', projectDeleted: true });
    expect(deleted.projectDeleted).toBe(true);
    expect(canRemoveGroup(deleted)).toBe(true);
    expect(groupProjectNote(deleted)).toMatch(/deleted in eProjects/);
    expect(groupRemovalMessage(deleted)).toMatch(/was deleted in eProjects, so the group can be removed/);
    const withProject = { projectId: 'agp_1', projectDeleted: false };
    expect(canRemoveGroup(withProject)).toBe(false);
    expect(groupProjectNote(withProject)).toBe('Has a shared planning project.');
    expect(canRemoveGroup({ projectId: '' })).toBe(true);
    expect(groupProjectNote({ projectId: '' })).toBe('No project yet: any member can create it.');
    expect(groupRemovalMessage({ projectId: '' })).toMatch(/no project yet/);
  });

  test('only active or finished enrollments can be grouped', () => {
    expect(groupableLearners(roster).map((learner) => learner.userId)).toEqual(['a', 'b', 'c', 'd']);
  });

  test('new drafts get a server-valid id that is not in use', () => {
    const draft = newGroupDraft(groups, 1000);
    expect(draft).toEqual({ groupId: 'g' + (1000).toString(36), name: 'Group 2', memberIds: [], isNew: true });
    expect(draft.groupId).toMatch(/^[A-Za-z0-9_-]{1,40}$/);
    const clash = newGroupDraft([{ groupId: 'g' + (1000).toString(36) }], 1000);
    expect(clash.groupId).not.toBe('g' + (1000).toString(36));
    expect(editGroupDraft(groups[0])).toEqual({ groupId: 'g1', name: 'Group 1', memberIds: ['d'], isNew: false });
  });

  test('options explain who cannot be added', () => {
    const draft = { groupId: 'g2', name: 'Group 2', memberIds: ['a'], isNew: true };
    const options = groupLearnerOptions(groupableLearners(roster), groups, draft);
    expect(options.find((option) => option.userId === 'a')).toMatchObject({ checked: true, disabled: false, note: '' });
    expect(options.find((option) => option.userId === 'b')).toMatchObject({ checked: false, disabled: false });
    expect(options.find((option) => option.userId === 'c')).toMatchObject({ disabled: true, note: 'other class' });
    expect(options.find((option) => option.userId === 'd')).toMatchObject({ disabled: true, note: 'in another group' });
    // Editing g1 itself: its own member is not "in another group".
    expect(groupLearnerOptions(roster, groups, editGroupDraft(groups[0])).find((option) => option.userId === 'd')).toMatchObject({ checked: true, disabled: false });
    expect(draftCohort(draft, roster)).toBe('k1');
    expect(draftCohort({ ...draft, memberIds: [] }, roster)).toBeNull();
  });

  test('a full group disables the rest and toggling never exceeds 8', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({ userId: `u${index}`, displayName: `U${index}`, cohortId: '', enrollmentStatus: 'active' }));
    let draft = { groupId: 'g', name: 'Big', memberIds: [], isNew: true };
    for (const learner of many) draft = toggleGroupMember(draft, learner.userId);
    expect(draft.memberIds.length).toBe(8);
    expect(groupLearnerOptions(many, [], draft).find((option) => option.userId === 'u8')).toMatchObject({ disabled: true, note: 'group is full' });
    expect(toggleGroupMember(draft, 'u0').memberIds).not.toContain('u0');
  });

  test('draft problems match the server', () => {
    const base = { groupId: 'g', name: 'Team', memberIds: ['a', 'b'], isNew: true };
    expect(groupDraftProblem(base, roster)).toBeNull();
    expect(groupDraftProblem({ ...base, name: '   ' }, roster)).toBe('Give the group a name (up to 80 characters).');
    expect(groupDraftProblem({ ...base, name: 'x'.repeat(81) }, roster)).toMatch(/80/);
    expect(groupDraftProblem({ ...base, memberIds: ['a'] }, roster)).toBe('A group has 2 to 8 learners.');
    expect(groupDraftProblem({ ...base, memberIds: ['a', 'a'] }, roster)).toBe('A learner is listed twice.');
    expect(groupDraftProblem({ ...base, memberIds: ['a', 'c'] }, roster)).toBe('Every member must be in the same class.');
  });
});

describe('callable errors', () => {
  test('codes lose the SDK prefix', () => {
    expect(callableCode(callableError('functions/permission-denied', 'x'))).toBe('permission-denied');
    expect(callableCode(new Error('plain'))).toBe('');
    expect(callableCode(null)).toBe('');
  });

  test('people-facing refusals pass through; others fall back', () => {
    expect(ownerToolMessage(callableError('functions/failed-precondition', 'A learner can be in one group per assignment.'), 'fallback')).toBe('A learner can be in one group per assignment.');
    expect(ownerToolMessage(callableError('functions/resource-exhausted', 'This assignment has the most groups it can.'), 'fallback')).toBe('This assignment has the most groups it can.');
    expect(ownerToolMessage(callableError('functions/internal', 'internal'), 'fallback')).toBe('fallback');
    expect(ownerToolMessage(callableError('functions/unavailable', 'network'), 'fallback')).toBe('fallback');
    expect(ownerToolMessage('nope', 'fallback')).toBe('fallback');
  });
});

describe('offline licence terms', () => {
  const saved = { label: 'Course licence', notes: '', maxDevices: 2, durationDays: 7 };

  test('draft round-trips the saved terms', () => {
    expect(offlineTermsDraft(saved)).toEqual({ label: 'Course licence', notes: '', maxDevices: '2', durationDays: '7' });
    expect(parseOfflineTermsDraft(offlineTermsDraft(saved))).toEqual({ ok: true, terms: saved });
  });

  test('bounds: 1-5 devices, 1-30 days, whole numbers only', () => {
    const draft = offlineTermsDraft(saved);
    expect(parseOfflineTermsDraft({ ...draft, maxDevices: '0' })).toMatchObject({ ok: false, field: 'maxDevices' });
    expect(parseOfflineTermsDraft({ ...draft, maxDevices: '6' })).toMatchObject({ ok: false, field: 'maxDevices', error: 'Devices per learner must be a whole number from 1 to 5.' });
    expect(parseOfflineTermsDraft({ ...draft, maxDevices: '2.5' })).toMatchObject({ ok: false, field: 'maxDevices' });
    expect(parseOfflineTermsDraft({ ...draft, maxDevices: '' })).toMatchObject({ ok: false, field: 'maxDevices' });
    expect(parseOfflineTermsDraft({ ...draft, durationDays: '31' })).toMatchObject({ ok: false, field: 'durationDays', error: 'Licence days must be a whole number from 1 to 30.' });
    expect(parseOfflineTermsDraft({ ...draft, maxDevices: ' 5 ', durationDays: '30' })).toEqual({ ok: true, terms: { ...saved, maxDevices: 5, durationDays: 30 } });
    expect(parseOfflineTermsDraft({ ...draft, durationDays: '1' })).toMatchObject({ ok: true });
  });

  test('text limits and the default name', () => {
    const draft = offlineTermsDraft(saved);
    expect(parseOfflineTermsDraft({ ...draft, label: 'x'.repeat(81) })).toMatchObject({ ok: false, field: 'label' });
    expect(parseOfflineTermsDraft({ ...draft, notes: 'x'.repeat(501) })).toMatchObject({ ok: false, field: 'notes' });
    expect(parseOfflineTermsDraft({ ...draft, label: '   ', notes: ' Keep it on school tablets ' })).toEqual({ ok: true, terms: { ...saved, notes: 'Keep it on school tablets' } });
  });

  test('changed compares every field', () => {
    expect(offlineTermsChanged(saved, saved)).toBe(false);
    expect(offlineTermsChanged({ ...saved, durationDays: 8 }, saved)).toBe(true);
    expect(offlineTermsChanged({ ...saved, label: 'School licence' }, saved)).toBe(true);
  });
});
