import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { GripVertical } from 'lucide-react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { BoardDragHandlers } from '@/lib/hooks/useBoardDrag';
import type { Task } from '@/lib/types/project';

type BoardDragHandleProps = {
  task: Task;
  groupKey: string;
  drag: BoardDragHandlers;
  /** For a screen reader: one place up or down in the column. Left out at either end. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
};

/** The grip on a board card. Drag it to move the card; the rest of the card still scrolls, opens and selects. */
export default function BoardDragHandle({ task, groupKey, drag, onMoveUp, onMoveDown }: BoardDragHandleProps) {
  const { colors } = useAppTheme();
  const gripRef = useRef<View>(null);
  // Cards are reused while a column scrolls, so the gesture stays the same and reads the card it starts on.
  const current = useRef({ task, groupKey });
  useEffect(() => { current.current = { task, groupKey }; }, [groupKey, task]);
  // Touching another grip, or only tapping this one, must not end the drag that is going on.
  const hasStarted = useRef(false);
  const gesture = useMemo(() => Gesture.Pan()
    .runOnJS(true)
    // Starts before the column or the board would scroll.
    .minDistance(2)
    .onStart((event) => { hasStarted.current = true; void drag.start(current.current.task, current.current.groupKey, gripRef.current, { x: event.x, y: event.y }); })
    .onUpdate((event) => drag.move(event.translationX, event.translationY))
    .onFinalize((_event, isDone) => { if (!hasStarted.current) return; hasStarted.current = false; drag.end(isDone); }), [drag]);
  const actions = [...(onMoveUp ? [{ name: 'up', label: 'Move up' }] : []), ...(onMoveDown ? [{ name: 'down', label: 'Move down' }] : [])];
  return (
    <GestureDetector gesture={gesture}>
      <View ref={gripRef} collapsable={false} accessible accessibilityLabel={`Move ${task.title}`} accessibilityHint="Drag to another place, or use the actions" accessibilityActions={actions}
        onAccessibilityAction={({ nativeEvent }) => (nativeEvent.actionName === 'up' ? onMoveUp?.() : nativeEvent.actionName === 'down' ? onMoveDown?.() : undefined)} style={styles.grip}>
        <GripVertical size={18} color={colors.mutedText} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ grip: { width: 40, minHeight: 48, alignItems: 'center', justifyContent: 'center' } });
