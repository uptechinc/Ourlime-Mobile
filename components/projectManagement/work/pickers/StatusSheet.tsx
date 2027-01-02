import { ScrollView } from 'react-native';
import { Pencil } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { WorkflowStatus } from '@/lib/types/project';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type StatusSheetProps = {
  visible: boolean;
  title?: string;
  /** projectInsightRules.workflowOf(project), or a WorkProject's workflow. */
  workflow: readonly WorkflowStatus[];
  /** ID of the chosen status (statusOfTask(workflow, task).id); '' when several tasks differ. */
  selectedId: string;
  onSelect: (status: WorkflowStatus) => void;
  /** Adds "Edit statuses" at the end, for people who may change them. */
  onEditStatuses?: () => void;
  onClose: () => void;
};

/** The project's own statuses. A tap chooses and closes; save projectInsightRules.statusChange(workflow, status). */
export default function StatusSheet({ visible, title = 'Status', workflow, selectedId, onSelect, onEditStatuses, onClose }: StatusSheetProps) {
  const { colors } = useAppTheme();
  const handleSelect = (status: WorkflowStatus): void => {
    onClose();
    if (status.id !== selectedId) onSelect(status);
  };
  return (
    <PickerSheet visible={visible} title={title} onClose={onClose}>
      <ScrollView>
        {workflow.map((status) => <PickerRow key={status.id} label={status.name} leading={<StatusMark status={status} />} isSelected={status.id === selectedId} onPress={() => handleSelect(status)} />)}
        {onEditStatuses ? <PickerRow role="button" label="Edit statuses" leading={<Pencil size={18} color={colors.icon} />} onPress={() => { onClose(); afterModalClose(onEditStatuses); }} /> : null}
      </ScrollView>
    </PickerSheet>
  );
}
