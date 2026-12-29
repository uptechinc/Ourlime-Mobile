import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { format, parseISO } from 'date-fns';
import { CalendarDays, ChevronRight, Folder, User } from 'lucide-react-native';
import { TASK_TITLE_LENGTH, useMakeTask } from '@/components/chat/group/conversation/useMakeTask';
import SheetNote from '@/components/chat/group/info/SheetNote';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import DateSheet from '@/components/projectManagement/work/pickers/DateSheet';
import PeopleSheet from '@/components/projectManagement/work/pickers/PeopleSheet';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { peopleOfWork } from '@/components/projectManagement/work/pickers/pickerPeople';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupMessage, GroupTaskLink } from '@/lib/types/groupChat';

type MakeTaskSheetProps = {
  /** The message it is made from; null for a new task. */
  message: GroupMessage | null;
  userId: string;
  onCreated: (task: GroupTaskLink) => void;
  onClose: () => void;
};

/** A project task from a message: title, project, person and day. Mount it only while open. */
export default function MakeTaskSheet({ message, userId, onCreated, onClose }: MakeTaskSheetProps) {
  const { colors } = useAppTheme();
  const { form, change, projects, project, chooseProject, loadError, load, saveError, isSaving, save } = useMakeTask(message, onCreated);
  const [picker, setPicker] = useState<'project' | 'person' | 'date' | null>(null);
  const assignee = project?.members.find((member) => member.userId === form.assigneeId);
  const isFormShown = !loadError && projects !== null && projects.length > 0;
  const more = <ChevronRight size={18} color={colors.mutedText} />;

  const handleSave = async (): Promise<void> => { if (await save()) onClose(); };
  const handleClose = (): void => { if (!isSaving) onClose(); };

  return (
    <PickerSheet visible title={message ? 'Make a task' : 'New task'} onClose={handleClose} isLocked={isSaving} actionLabel={isFormShown && !isSaving ? 'Create' : undefined} onAction={() => void handleSave()} isActionDisabled={!form.title.trim() || !project}>
      {loadError ? (
        <View style={styles.form}>
          <SheetNote text={loadError} />
          <View style={styles.inset}><ProjectButton label="Try again" variant="secondary" onPress={() => void load()} /></View>
        </View>
      ) : projects === null ? (
        <View accessibilityLabel="Loading your projects" style={[styles.form, styles.inset]}>
          <Skeleton style={styles.bar} /><Skeleton style={styles.bar} /><Skeleton style={styles.bar} />
        </View>
      ) : projects.length === 0 ? (
        <SheetNote text="You are not in a project where you can add tasks. Create one under Projects first." />
      ) : (
        <View style={styles.form}>
          {isSaving ? (
            <View accessible accessibilityLiveRegion="polite" accessibilityLabel="Creating the task…" style={styles.saving}>
              <ActivityIndicator color={colors.accent} />
              <Text style={{ color: colors.mutedText, fontSize: 14 }}>Creating the task…</Text>
            </View>
          ) : null}
          {saveError ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructiveText }]}>{saveError}</Text> : null}
          <TextInput value={form.title} onChangeText={(title) => change({ title })} multiline maxLength={TASK_TITLE_LENGTH} placeholder="What needs to be done?" placeholderTextColor={colors.mutedText} accessibilityLabel="Task title" style={[styles.title, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
          <View>
            <PickerRow role="button" label={project?.name ?? 'Choose a project'} accessibilityLabel={`Project: ${project?.name ?? 'none'}`} leading={<Folder size={20} color={colors.icon} />} trailing={more} onPress={() => setPicker('project')} />
            <PickerRow role="button" label={assignee ? (assignee.userId === userId ? 'Me' : assignee.name) : 'Assign to someone'} accessibilityLabel={`Assigned to: ${assignee?.name ?? 'nobody'}`} leading={<User size={20} color={colors.icon} />} trailing={more} onPress={() => setPicker('person')} />
            <PickerRow role="button" label={form.dueDate ? format(parseISO(form.dueDate), 'EEEE d MMMM') : 'Add a due date'} accessibilityLabel={`Due date: ${form.dueDate ? format(parseISO(form.dueDate), 'EEEE d MMMM') : 'none'}`} leading={<CalendarDays size={20} color={colors.icon} />} trailing={more} onPress={() => setPicker('date')} />
          </View>
        </View>
      )}
      <PickerSheet visible={picker === 'project'} isTall title="Project" onClose={() => setPicker(null)}>
        <View style={styles.fill}>
          <FlashList
            data={projects ?? []}
            extraData={form.projectId}
            keyExtractor={(entry) => entry.projectId}
            renderItem={({ item }) => <PickerRow label={item.name} isSelected={item.projectId === form.projectId} onPress={() => { chooseProject(item); setPicker(null); }} />}
          />
        </View>
      </PickerSheet>
      <PeopleSheet visible={picker === 'person'} isMultiple={false} people={peopleOfWork(project?.members ?? [])} currentUserId={userId} selectedIds={form.assigneeId ? [form.assigneeId] : []} onChange={(ids) => change({ assigneeId: ids[0] ?? '' })} onClose={() => setPicker(null)} />
      <DateSheet visible={picker === 'date'} value={form.dueDate} onSelect={(dueDate) => change({ dueDate: dueDate.slice(0, 10) })} onClose={() => setPicker(null)} />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  form: { gap: 12, paddingTop: 8 },
  inset: { paddingHorizontal: 16, gap: 12 },
  bar: { height: 48, borderRadius: 12 },
  title: { minHeight: 48, maxHeight: 144, marginHorizontal: 16, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  saving: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  error: { paddingHorizontal: 16, fontSize: 14, lineHeight: 20 },
});
