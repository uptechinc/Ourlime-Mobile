import { useRouter } from 'expo-router';
import { Switch, Text, View } from 'react-native';
import { ProjectEditSheet, ProjectOptionChips, ProjectTextField } from '@/components/projectManagement/ProjectFormParts';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useCommunityTaskConversion, type CommunityTaskConversionMode } from '@/lib/hooks/useCommunityTaskConversion';

type CommunityTaskConversionSheetProps = { communityId: string; postId: string; userId: string; onClose: () => void; mode?: CommunityTaskConversionMode };

export function CommunityTaskConversionSheet({ communityId, postId, userId, onClose, mode = 'direct' }: CommunityTaskConversionSheetProps) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const form = useCommunityTaskConversion(communityId, postId, userId, mode);
  const asking = mode === 'request';
  const selected = form.projects.find((project) => project.id === form.projectId);

  const handleSave = () => {
    if (form.requested) { onClose(); return; }
    if (!form.result) { void form.save(); return; }
    const { projectId, taskId } = form.result;
    onClose();
    router.push({ pathname: '/projectManagement/[id]', params: { id: projectId, task: taskId } });
  };

  const done = Boolean(form.result) || form.requested;
  return <ProjectEditSheet visible title={form.requested ? 'Request sent' : form.result ? 'Task created' : asking ? 'Ask to use this discussion' : 'Create a project task'}
    subtitle={form.requested ? 'The author sees your task wording and your name, not the project. The task is created only if they agree. Follow it in this Community’s Projects tab.'
      : form.result ? 'The task is available in the selected project.'
        : asking ? 'Write a task for a project you contribute to. The author decides whether their discussion is linked as its source; their words are not copied.'
          : 'Write a task for a project you contribute to. Your discussion stays in the Community.'}
    saveLabel={form.requested ? 'Done' : form.result ? 'Open task' : asking ? 'Ask the author' : 'Create task'} cancelLabel={done ? 'Close' : 'Cancel'}
    isSaving={form.saving} isSaveDisabled={!done && !form.canSubmit} error={form.error}
    onClose={onClose} onSave={handleSave}>
    {done ? null : <>
      {form.busy && !form.saving ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading projects…</Text> : null}
      {!form.loaded && form.error ? <ProjectButton label="Reload projects" variant="secondary" isDisabled={form.busy} onPress={() => void form.load()} /> : null}
      {form.loaded && form.projects.length === 0 && !form.cursor ? <Text style={{ color: colors.secondaryText }}>You have no active projects where you can create tasks.</Text> : null}
      {form.projects.length && !form.saving ? <ProjectOptionChips label="Project" value={form.projectId}
        options={form.projects.map(({ id, name }) => ({ value: id, label: name }))} onChange={form.setProjectId} /> : null}
      {form.cursor ? <ProjectButton label="Show more projects" variant="secondary" isDisabled={form.busy} onPress={() => void form.load(form.cursor ?? undefined)} /> : null}
      {selected ? <>
        <ProjectTextField label="Task title" value={form.title} onChangeText={form.setTitle} maxLength={200} isRequired isDisabled={form.saving} />
        <ProjectTextField label="Description" value={form.description} onChangeText={form.setDescription} multiline maxLength={2500} isDisabled={form.saving} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ color: colors.text, flex: 1 }}>{asking
            ? `Ask the author to link their discussion to this task. If they agree, the task is shared with the team in ${selected.name}.`
            : `Share this task text with the team in ${selected.name}.`}</Text>
          <Switch value={form.consent} onValueChange={form.setConsent} disabled={form.saving}
            accessibilityLabel={asking ? `Ask the author to link their discussion to a task in ${selected.name}` : `Share task text with ${selected.name}`} />
        </View>
      </> : null}
    </>}
  </ProjectEditSheet>;
}
