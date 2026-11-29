import { useRef, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { ProjectEditSheet } from '@/components/projectManagement/ProjectFormParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ASSIGNMENT_STARTER_TASKS } from '@/lib/types/assignmentProject';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { app } from '@/lib/firebaseConfig';

type AssignmentProjectButtonProps = { courseId: string; lessonId: string };

export default function AssignmentProjectButton({ courseId, lessonId }: AssignmentProjectButtonProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [includeStarterTasks, setIncludeStarterTasks] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);

  async function openProject() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const request = httpsCallable<{ action: 'create_assignment_project'; courseId: string; lessonId: string; includeStarterTasks: boolean }, { projectId: string }>(getFunctions(app), 'manageLearning');
      const { data } = await request({ action: 'create_assignment_project', courseId, lessonId, includeStarterTasks });
      setConfirm(false);
      router.push({ pathname: '/projectManagement/[id]', params: { id: data.projectId } });
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The assignment project could not open.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: 6, alignItems: 'flex-start' }}>
      <ELearningButton label="Plan in eProjects" variant="secondary" isDisabled={busy} onPress={() => setConfirm(true)} />
      <ProjectEditSheet visible={confirm} title="Plan this assignment in eProjects?"
        subtitle="Open your private planning project or create one if needed. Course materials and submissions stay in eLearning."
        saveLabel="Open private project" isSaving={busy} error={error} onClose={() => setConfirm(false)} onSave={() => void openProject()}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>Add starter tasks when creating the project</Text>
          <Switch value={includeStarterTasks} disabled={busy} onValueChange={setIncludeStarterTasks} accessibilityLabel="Add starter tasks when creating the project" />
        </View>
        {includeStarterTasks ? <View style={{ gap: 4 }}>{ASSIGNMENT_STARTER_TASKS.map((title) => <Text key={title} style={{ color: colors.secondaryText }}>{title}</Text>)}</View> : null}
      </ProjectEditSheet>
    </View>
  );
}
