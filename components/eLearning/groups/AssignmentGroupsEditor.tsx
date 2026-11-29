import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import CustomModal from '@/components/ui/CustomModal';
import { ELearningButton, ELEARNING_ACTION_GREEN } from '@/components/eLearning/ELearningParts';
import { FieldMessage, FormField } from '@/components/eLearning/instructor/InstructorForm';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { learningCollaborationService } from '@/lib/services/LearningCollaborationService';
import { teachingWorkflowService } from '@/lib/services/TeachingWorkflowService';
import {
  callableCode,
  canRemoveGroup,
  editGroupDraft,
  GROUP_LIMIT,
  GROUP_MAX_MEMBERS,
  GROUP_MIN_MEMBERS,
  GROUP_NAME_MAX,
  groupableLearners,
  groupDraftProblem,
  groupLearnerOptions,
  groupProjectNote,
  groupRemovalMessage,
  newGroupDraft,
  ownerToolMessage,
  toggleGroupMember,
  type GroupDraft,
} from '@/lib/services/LearningOwnerToolRules';
import type { AssignmentGroup, AssignmentGroupMember } from '@/lib/types/learningCollaboration';
import type { RosterLearner } from '@/lib/types/course';

type AssignmentGroupsEditorProps = {
  courseId: string;
  lessonId: string;
  /** The server refused the manager actions (the caller is not the owner or an administrator). */
  onRefused: (message: string) => void;
};

const RIPPLE = { color: 'rgba(15,23,42,0.12)' };
const PROJECT_STATE: { [state in AssignmentGroupMember['inProject']]: string } = { owner: 'owns the project', accepted: 'in the project', invited: 'invited', none: 'not in the project yet' };

/**
 * The course owner's (or an administrator's) groups for one assignment in the app, as on the website (flag
 * `groupAssignmentProjects`): 2 to 8 enrolled learners of one class per group, one group per learner, at most 50 groups.
 * The server checks everything again (blocked learners, minors, the project's members) and its refusal is shown.
 * A group with a project is never removed here; changing its members invites or removes them on the project. A group
 * whose project was deleted in eProjects says so and can be removed (the server re-checks that the project is gone).
 */
export default function AssignmentGroupsEditor({ courseId, lessonId, onRefused }: AssignmentGroupsEditorProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [groups, setGroups] = useState<AssignmentGroup[] | null>(null);
  const [roster, setRoster] = useState<RosterLearner[]>([]);
  const [isRosterTruncated, setIsRosterTruncated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [draft, setDraft] = useState<GroupDraft | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [removing, setRemoving] = useState<AssignmentGroup | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [loadedGroups, loadedRoster] = await Promise.all([
        learningCollaborationService.assignmentGroups(courseId, lessonId),
        teachingWorkflowService.getRoster(courseId, null),
      ]);
      setGroups(loadedGroups);
      setRoster(groupableLearners(loadedRoster.learners));
      setIsRosterTruncated(loadedRoster.truncated);
    } catch (loadError: unknown) {
      console.error('[AssignmentGroupsEditor.load] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
      const message = ownerToolMessage(loadError, 'Groups could not load.');
      if (callableCode(loadError) === 'permission-denied') onRefused(message);
      else setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [courseId, lessonId, onRefused]);
  useEffect(() => { void load(); }, [load]);

  const options = useMemo(() => (draft && groups ? groupLearnerOptions(roster, groups, draft) : []), [draft, groups, roster]);
  const problem = draft ? groupDraftProblem(draft, roster) : null;

  const openDraft = (next: GroupDraft) => { setSheetError(null); setDraft(next); };
  const closeDraft = () => { if (!isSaving) { setDraft(null); setSheetError(null); } };

  const save = async (): Promise<void> => {
    if (!draft) return;
    if (problem) { setSheetError(problem); return; }
    setIsSaving(true);
    setSheetError(null);
    try {
      await learningCollaborationService.saveAssignmentGroup(courseId, lessonId, { groupId: draft.groupId, name: draft.name.trim().replace(/\s+/g, ' '), memberIds: draft.memberIds });
      setDraft(null);
      setNotice(draft.isNew ? 'Group saved.' : 'Group saved. Learners you added are invited to its project, if it has one.');
      await load();
    } catch (saveError: unknown) {
      console.error('[AssignmentGroupsEditor.save] Error:', saveError instanceof Error ? saveError.message : 'Unknown error');
      setSheetError(ownerToolMessage(saveError, 'The group could not be saved. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async (): Promise<void> => {
    const group = removing;
    if (!group) return;
    setIsSaving(true);
    try {
      await learningCollaborationService.removeAssignmentGroup(courseId, lessonId, group.groupId);
      setRemoving(null);
      setNotice(`${group.name} was removed.`);
      await load();
    } catch (removeError: unknown) {
      console.error('[AssignmentGroupsEditor.remove] Error:', removeError instanceof Error ? removeError.message : 'Unknown error');
      setRemoving(null);
      setNotice(ownerToolMessage(removeError, 'The group could not be removed. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  if (groups === null) {
    if (error) {
      return (
        <View style={styles.card}>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
          <ELearningButton label="Try again" variant="secondary" isBusy={isLoading} onPress={() => void load()} />
        </View>
      );
    }
    return <View style={styles.center}><ActivityIndicator color={colors.accent} accessibilityLabel="Loading the groups" /></View>;
  }

  return (
    <View style={styles.column}>
      <View style={styles.headRow}>
        <Text accessibilityRole="header" style={[styles.heading, styles.flex]}>Groups ({groups.length})</Text>
        <ELearningButton label="New group" isDisabled={groups.length >= GROUP_LIMIT || isLoading} accessibilityLabel="Make a new group" onPress={() => openDraft(newGroupDraft(groups, Date.now()))} />
      </View>
      <Text style={styles.muted}>{GROUP_MIN_MEMBERS} to {GROUP_MAX_MEMBERS} learners from one class. A learner under 18 can only be grouped within a class. Learners are in one group per assignment.</Text>
      {groups.length >= GROUP_LIMIT ? <Text style={styles.muted}>This assignment has the most groups it can ({GROUP_LIMIT}).</Text> : null}
      {error ? (
        <View style={styles.card}>
          <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
          <ELearningButton label="Try again" variant="secondary" isBusy={isLoading} onPress={() => void load()} />
        </View>
      ) : null}
      {groups.length === 0 ? <Text style={styles.empty}>No groups yet. Make one with New group.</Text> : null}
      {groups.map((group) => (
        <View key={group.groupId} style={styles.card}>
          <Text style={styles.title}>{group.name}</Text>
          {group.members.map((member) => <Text key={member.userId} style={styles.body}>{member.name} <Text style={styles.muted}>· {PROJECT_STATE[member.inProject]}</Text></Text>)}
          <Text style={group.projectDeleted ? styles.warning : styles.muted}>{groupProjectNote(group)}</Text>
          <View style={styles.row}>
            <ELearningButton label="Edit" variant="secondary" accessibilityLabel={`Edit ${group.name}`} isDisabled={isSaving} onPress={() => openDraft(editGroupDraft(group))} style={styles.flex} />
            {canRemoveGroup(group) ? <ELearningButton label="Remove" variant="danger" accessibilityLabel={`Remove ${group.name}`} isDisabled={isSaving} onPress={() => setRemoving(group)} style={styles.flex} /> : null}
          </View>
        </View>
      ))}

      {draft ? (
        <ScheduleSheet visible title={draft.isNew ? 'New group' : `Edit ${draft.name || 'group'}`} description="Choose 2 to 8 learners from the same class." onClose={closeDraft}
          footer={<>
            <ELearningButton label="Cancel" variant="secondary" isDisabled={isSaving} onPress={closeDraft} />
            <ELearningButton label="Save group" busyLabel="Saving…" isBusy={isSaving} isDisabled={problem !== null} onPress={() => void save()} />
          </>}>
          <FormField label="Group name" value={draft.name} onChange={(name) => { setDraft((current) => (current ? { ...current, name } : current)); setSheetError(null); }} maxLength={GROUP_NAME_MAX} required />
          <View style={styles.list} accessibilityLabel={`Learners, ${draft.memberIds.length} chosen of ${GROUP_MIN_MEMBERS} to ${GROUP_MAX_MEMBERS}`}>
            <Text style={styles.label}>Learners ({draft.memberIds.length} of {GROUP_MIN_MEMBERS}–{GROUP_MAX_MEMBERS})</Text>
            {roster.length === 0 ? <Text style={styles.muted}>No enrolled learners yet.</Text> : null}
            {isRosterTruncated ? <Text style={styles.muted}>Only the first learners of the roster are listed.</Text> : null}
            {options.map((option) => (
              <Pressable
                key={option.userId}
                accessibilityRole="checkbox"
                accessibilityLabel={option.note ? `${option.name}, ${option.note}` : option.name}
                accessibilityState={{ checked: option.checked, disabled: option.disabled }}
                disabled={option.disabled || isSaving}
                onPress={() => { setDraft((current) => (current ? toggleGroupMember(current, option.userId) : current)); setSheetError(null); }}
                android_ripple={RIPPLE}
                style={[styles.option, option.checked && styles.optionChecked, option.disabled && styles.optionDisabled]}
              >
                <View style={[styles.checkBox, option.checked && styles.checkBoxChecked]}>{option.checked ? <Check size={14} color="#ffffff" strokeWidth={3} /> : null}</View>
                <Text numberOfLines={1} style={[styles.optionText, option.disabled && styles.mutedText]}>{option.name}{option.note ? ` · ${option.note}` : ''}</Text>
              </Pressable>
            ))}
          </View>
          {!draft.isNew ? <Text style={styles.muted}>Learners you take out lose access to the group&apos;s project; learners you add are invited to it.</Text> : null}
          {sheetError ? <FieldMessage error={sheetError} /> : problem ? <FieldMessage hint={problem} /> : null}
        </ScheduleSheet>
      ) : null}

      <CustomModal
        visible={removing !== null}
        type="warning"
        title={`Remove ${removing?.name ?? 'this group'}?`}
        message={removing ? groupRemovalMessage(removing) : ''}
        confirmText="Remove"
        cancelText="Cancel"
        isLoading={isSaving}
        onConfirm={() => void remove()}
        onCancel={() => setRemoving(null)}
        onClose={() => { if (!isSaving) setRemoving(null); }}
      />
      <CustomModal visible={notice !== null} type="info" title="Groups" message={notice ?? ''} confirmText="OK" onConfirm={() => setNotice(null)} onClose={() => setNotice(null)} />
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  center: { paddingVertical: 32, alignItems: 'center', justifyContent: 'center' },
  column: { gap: 12 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { gap: 8, padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  heading: { color: colors.text, fontSize: 18, fontWeight: '800' },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  mutedText: { color: colors.mutedText },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  error: { color: colors.destructiveText, fontSize: 13, lineHeight: 18 },
  warning: { color: colors.text, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  empty: { color: colors.mutedText, fontSize: 14, lineHeight: 20, padding: 14, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  list: { gap: 8 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  optionChecked: { borderColor: ELEARNING_ACTION_GREEN },
  optionDisabled: { opacity: 0.6 },
  optionText: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14 },
  checkBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkBoxChecked: { backgroundColor: ELEARNING_ACTION_GREEN, borderColor: ELEARNING_ACTION_GREEN },
});
