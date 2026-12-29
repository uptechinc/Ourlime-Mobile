import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { CalendarRange, FileText, Hourglass, Link2, Milestone as MilestoneIcon, Paperclip, Repeat, Tag, X } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { PROJECT_GUTTER, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { formatCalendarDate, formatFileSize } from '@/components/projectManagement/projectFormat';
import { repeatLabel } from '@/components/projectManagement/work/pickers/RepeatSheet';
import { TaskValueRow } from '@/components/projectManagement/work/task/TaskParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { NewTaskValues } from '@/lib/hooks/useNewTask';
import type { Milestone, PickedTaskFile, TaskTemplate } from '@/lib/types/project';

export type NewTaskPicker = 'status' | 'people' | 'dueDate' | 'priority' | 'startDate' | 'milestone' | 'repeat' | 'estimate' | 'tags' | 'dependencies' | 'template';
type NewTaskOptionsProps = {
  values: NewTaskValues;
  milestones: readonly Milestone[];
  templates: readonly TaskTemplate[];
  /** Only the project owner may add files before the task exists. */
  canAttach: boolean;
  onChange: (updates: Partial<NewTaskValues>) => void;
  onOpenPicker: (picker: NewTaskPicker) => void;
};
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** "More options" of the New task sheet. */
export default function NewTaskOptions({ values, milestones, templates, canAttach, onChange, onOpenPicker }: NewTaskOptionsProps) {
  const { colors } = useAppTheme();
  const handlePickFiles = async (): Promise<void> => {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: true });
    if (result.canceled) return;
    const picked = result.assets.map((asset): PickedTaskFile => ({ uri: asset.uri, name: asset.name, size: asset.size ?? 0, mimeType: asset.mimeType ?? 'application/octet-stream' }));
    const accepted = picked.filter((file) => file.size > 0 && file.size <= MAX_ATTACHMENT_BYTES);
    if (accepted.length < picked.length) toast.error(`Files can be up to 10 MB. Not added: ${picked.filter((file) => !accepted.includes(file)).map((file) => file.name).join(', ')}`);
    onChange({ files: [...values.files, ...accepted] });
  };
  return (
    <View style={{ paddingBottom: 8 }}>
      <TextInput value={values.description} onChangeText={(description) => onChange({ description })} multiline maxLength={100000} placeholder="Description" placeholderTextColor={colors.mutedText} accessibilityLabel="Description" style={[styles.description, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
      {templates.length > 0 ? <TaskValueRow label="Template" value={templates.find((template) => template.id === values.templateId)?.name ?? ''} icon={<FileText size={20} color={colors.icon} />} onPress={() => onOpenPicker('template')} /> : null}
      <TaskValueRow label="Start date" value={formatCalendarDate(values.startDate)} emptyText="No date" icon={<CalendarRange size={20} color={colors.icon} />} onPress={() => onOpenPicker('startDate')} />
      <TaskValueRow label="Milestone" value={milestones.find((milestone) => milestone.id === values.milestoneId)?.name ?? ''} icon={<MilestoneIcon size={20} color={colors.icon} />} onPress={() => onOpenPicker('milestone')} />
      <TaskValueRow label="Waits on" value={values.dependencies.length > 0 ? `${values.dependencies.length} ${values.dependencies.length === 1 ? 'task' : 'tasks'}` : ''} emptyText="Nothing" icon={<Link2 size={20} color={colors.icon} />} onPress={() => onOpenPicker('dependencies')} />
      <TaskValueRow label="Repeat" value={repeatLabel(values.recurrence)} emptyText="Does not repeat" icon={<Repeat size={20} color={colors.icon} />} onPress={() => onOpenPicker('repeat')} />
      <TaskValueRow label="Tags" value={values.tags.join(', ')} icon={<Tag size={20} color={colors.icon} />} onPress={() => onOpenPicker('tags')} />
      <TaskValueRow label="Estimate" value={values.estimatedTime > 0 ? `${values.estimatedTime} h` : ''} icon={<Hourglass size={20} color={colors.icon} />} onPress={() => onOpenPicker('estimate')} />
      {canAttach ? <TaskValueRow label="Files" value="" emptyText="Add files" icon={<Paperclip size={20} color={colors.icon} />} onPress={() => void handlePickFiles()} /> : null}
      {values.files.map((file) => (
        <View key={file.uri} style={styles.file}>
          <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 15 }}>{file.name}</Text>
          <Text style={{ color: colors.mutedText, fontSize: 13 }}>{formatFileSize(file.size)}</Text>
          <ProjectIconButton size={44} accessibilityLabel={`Remove ${file.name}`} onPress={() => onChange({ files: values.files.filter((entry) => entry.uri !== file.uri) })}><X size={18} color={colors.icon} /></ProjectIconButton>
        </View>
      ))}
      <View style={styles.template}>
        <Text style={{ flex: 1, color: colors.text, fontSize: 15 }}>Also save as a template</Text>
        <Switch value={values.isSavedAsTemplate} onValueChange={(isSavedAsTemplate) => onChange({ isSavedAsTemplate })} accessibilityLabel="Also save as a template" trackColor={{ true: colors.accent, false: colors.border }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  description: { minHeight: 88, maxHeight: 200, marginHorizontal: PROJECT_GUTTER, marginVertical: 8, padding: 12, borderRadius: 12, borderWidth: 1, fontSize: 16, lineHeight: 22, textAlignVertical: 'top' },
  file: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 52, paddingRight: 8 },
  template: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: PROJECT_GUTTER },
});
