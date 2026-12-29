import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectService } from '@/lib/services/ProjectService';
import type { TaskTemplate } from '@/lib/types/project';

type TemplateSheetProps = { visible: boolean; projectId: string; templates: readonly TaskTemplate[]; selectedId: string; onSelect: (template: TaskTemplate) => void; onClose: () => void };

/** The project's saved task templates. Choosing one fills in the form. */
export default function TemplateSheet({ visible, projectId, templates, selectedId, onSelect, onClose }: TemplateSheetProps) {
  const { colors } = useAppTheme();
  const [deleting, setDeleting] = useState<TaskTemplate | null>(null);
  const handleDelete = async (): Promise<void> => {
    const template = deleting;
    setDeleting(null);
    if (!template) return;
    try {
      await projectService.deleteTaskTemplate(projectId, template.id);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'The template was not deleted. Try again.');
    }
  };
  return (
    <PickerSheet visible={visible} title="Template" onClose={onClose}>
      <ScrollView>
        {templates.map((template) => (
          <View key={template.id} style={styles.row}>
            <View style={{ flex: 1 }}><PickerRow label={template.name} isSelected={template.id === selectedId} onPress={() => { onClose(); onSelect(template); }} /></View>
            <ProjectIconButton size={44} accessibilityLabel={`Delete template ${template.name}`} onPress={() => setDeleting(template)}><Trash2 size={18} color={colors.icon} /></ProjectIconButton>
          </View>
        ))}
      </ScrollView>
      <CustomModal visible={deleting !== null} type="danger" title="Delete this template?" message={`"${deleting?.name ?? ''}" will no longer be offered to anyone in the project.`} confirmText="Delete" cancelText="Cancel" onConfirm={() => void handleDelete()} onClose={() => setDeleting(null)} />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 } });
