import Modal from '@/components/ui/SafeAreaModal';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import TaskScreen, { type TaskScreenProps } from '@/components/projectManagement/work/task/TaskScreen';
import AppToastHost from '@/components/ui/AppToastHost';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectMembers } from '@/lib/hooks/useProjectMembers';
import type { Task } from '@/lib/types/project';
import ReadableColumn from '@/components/ui/ReadableColumn';

type TaskDetailSheetProps = Omit<TaskScreenProps, 'task'> & {
  /** null closes the sheet. Pass the task from the live list, so changes show at once. */
  task: Task | null;
};

/** One task as a full-height sheet (Details and Activity). */
export default function TaskDetailSheet({ task, teamMembers, ...props }: TaskDetailSheetProps) {
  const { colors } = useAppTheme();
  const { members } = useProjectMembers(task ? props.project.id : null, teamMembers);
  if (!task) return null;
  return (
    <Modal visible animationType="slide" onRequestClose={props.onClose}><ReadableColumn>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.surface }}>
          <KeyboardSafeView style={{ flex: 1 }}>
            <TaskScreen key={task.id} {...props} task={task} teamMembers={members} />
          </KeyboardSafeView>
          <AppToastHost isInSheet />
        </SafeAreaView>
      </GestureHandlerRootView>
    </ReadableColumn></Modal>
  );
}
