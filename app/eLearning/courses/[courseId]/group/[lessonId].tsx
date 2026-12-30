import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Users } from 'lucide-react-native';
import { ELearningButton, ELearningEmptyState, ELearningHeader, ELEARNING_GUTTER } from '@/components/eLearning/ELearningParts';
import AssignmentGroupsEditor from '@/components/eLearning/groups/AssignmentGroupsEditor';
import CustomModal from '@/components/ui/CustomModal';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useLearningFeatures } from '@/lib/services/LearningFeatureService';
import { learningCollaborationService } from '@/lib/services/LearningCollaborationService';
import { callableCode, ownerToolMessage } from '@/lib/services/LearningOwnerToolRules';
import { serverMessage } from '@/lib/services/TeachingWorkflowService';
import type { AssignmentGroup, AssignmentGroupMember } from '@/lib/types/learningCollaboration';

const PROJECT_STATE: { [state in AssignmentGroupMember['inProject']]: string } = { owner: 'owns the project', accepted: 'in the project', invited: 'invited', none: 'not in the project yet' };
type ScreenMode = 'learner' | 'manager';

/**
 * Group work for one assignment (Round 3, flag `groupAssignmentProjects`, off by default). Learners see their group and
 * its one shared planning project in eProjects. The course owner or an administrator (opened with `manage=1` from the
 * instructor screens, or found when the learner view is refused) makes and edits the groups here. Hand-ins and
 * grades stay in eLearning.
 */
export default function AssignmentGroupScreen() {
  const router = useRouter();
  const { courseId, lessonId, manage } = useLocalSearchParams<{ courseId: string; lessonId: string; manage?: string }>();
  const course = typeof courseId === 'string' ? courseId : '';
  const lesson = typeof lessonId === 'string' ? lessonId : '';
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const features = useLearningFeatures();
  const [mode, setMode] = useState<ScreenMode>(manage === '1' ? 'manager' : 'learner');
  const triedModes = useRef(new Set<ScreenMode>());
  const [group, setGroup] = useState<AssignmentGroup | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [starterTasks, setStarterTasks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!course || !lesson) return;
    triedModes.current.add('learner');
    setError(null);
    try {
      setGroup(await learningCollaborationService.myAssignmentGroup(course, lesson));
    } catch (loadError: unknown) {
      console.error('[AssignmentGroupScreen.load] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
      // Not enrolled: the course owner or an administrator opened the learner link, so offer the group editor.
      if (callableCode(loadError) === 'permission-denied' && !triedModes.current.has('manager')) { setMode('manager'); return; }
      setGroup(undefined);
      setError(serverMessage(loadError, 'Your group could not load.'));
    }
  }, [course, lesson]);
  useEffect(() => { if (features.groupAssignmentProjects && mode === 'learner') void load(); }, [features.groupAssignmentProjects, load, mode]);

  // Not the owner or an administrator: back to the learner view, which shows its own answer (or the refusal).
  const handleManagerRefused = useCallback((message: string) => {
    triedModes.current.add('manager');
    setGroup(undefined);
    setError(triedModes.current.has('learner') ? message : null);
    setMode('learner');
  }, []);

  const create = async (groupId: string) => {
    setBusy(true);
    try {
      const { created } = await learningCollaborationService.createGroupProject(course, lesson, groupId, starterTasks);
      setNotice(created ? 'Group project created. Your group members are invited.' : 'Your group already has a project.');
      await load();
    } catch (createError: unknown) {
      console.error('[AssignmentGroupScreen.create] Error:', createError instanceof Error ? createError.message : 'Unknown error');
      setNotice(ownerToolMessage(createError, 'The group project could not be created.'));
    } finally {
      setBusy(false);
    }
  };

  const isManager = mode === 'manager';
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ELearningHeader title={isManager ? 'Assignment groups' : 'Group work'} subtitle="Assignment" onBack={() => router.back()} />
      {!features.groupAssignmentProjects ? (
        <ELearningEmptyState icon={<Users size={28} color={colors.mutedText} />} title="Group projects are not available yet"
          hint={isManager ? 'Groups for assignments are turned off for now. Learners hand in their own work.' : 'You can still plan this assignment in your own eProjects project from the assignment.'} />
      ) : isManager ? (
        <ScrollView contentContainerStyle={styles.column}>
          <AssignmentGroupsEditor courseId={course} lessonId={lesson} onRefused={handleManagerRefused} />
          <CopyrightFooter />
        </ScrollView>
      ) : group === undefined && !error ? (
        <View style={styles.center}><ActivityIndicator color={colors.accent} accessibilityLabel="Loading your group" /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.column}>
          {error ? (
            <View style={styles.card}>
              <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
              <ELearningButton label="Try again" variant="secondary" onPress={() => { triedModes.current.clear(); void load(); }} />
            </View>
          ) : null}
          {group === null ? <Text style={styles.empty}>You are not in a group for this assignment. Your instructor makes the groups.</Text> : null}
          {group ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>{group.name}</Text>
              {group.members.map((member) => <Text key={member.userId} style={styles.body}>{member.name} <Text style={styles.muted}>· {PROJECT_STATE[member.inProject]}</Text></Text>)}
              <Text style={styles.muted}>The project is for planning together. Hand in your work and see your grade on the assignment.</Text>
              {group.projectDeleted ? (
                <Text accessibilityRole="text" style={styles.body}>The group's project was deleted. Ask your instructor to set up the group again; then a new project can be created.</Text>
              ) : group.projectId ? (
                <ELearningButton label="Open the group project" onPress={() => router.push(`/projectManagement/${group.projectId}` as Href)} />
              ) : (
                <>
                  <View style={styles.toggle}>
                    <Text style={[styles.body, styles.flex]}>Add starter tasks</Text>
                    <Switch accessibilityLabel="Add starter tasks" value={starterTasks} onValueChange={setStarterTasks} trackColor={{ true: colors.accent, false: colors.border }} />
                  </View>
                  <ELearningButton label="Create the group project" isBusy={busy} busyLabel="Creating…" onPress={() => void create(group.groupId)} />
                </>
              )}
            </View>
          ) : null}
          <CopyrightFooter />
        </ScrollView>
      )}
      <CustomModal visible={notice !== null} type="info" title="Group work" message={notice ?? ''} confirmText="OK" onConfirm={() => setNotice(null)} onClose={() => setNotice(null)} />
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  column: { padding: ELEARNING_GUTTER, gap: 12, paddingBottom: 48 },
  card: { gap: 8, padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  heading: { color: colors.text, fontSize: 18, fontWeight: '800' },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  error: { color: colors.destructiveText, fontSize: 13, lineHeight: 18 },
  empty: { color: colors.mutedText, fontSize: 14, lineHeight: 20, padding: 14, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  toggle: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1 },
});
