import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

const UNDO_VISIBLE_MS = 5000;
type UndoButtonProps = { onPress: () => void };

/**
 * The toast listens for taps and swipes itself, and on Android that took the touch away from an ordinary button inside
 * it. A gesture of its own, inside the toast's, gets the touch first.
 */
function UndoButton({ onPress }: UndoButtonProps) {
  const { colors } = useAppTheme();
  const isUsed = useRef(false);
  const handlePress = (): void => {
    if (isUsed.current) return;
    isUsed.current = true;
    onPress();
  };
  const tap = Gesture.Tap().runOnJS(true).hitSlop(8).onEnd((_event, isDone) => { if (isDone) handlePress(); });
  return (
    <GestureDetector gesture={tap}>
      <View collapsable={false} accessible accessibilityRole="button" accessibilityLabel="Undo" accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={handlePress} style={[styles.button, { backgroundColor: colors.control }]}>
        <Text style={[styles.label, { color: colors.accentText }]}>Undo</Text>
      </View>
    </GestureDetector>
  );
}

/** "Finished", with a button that takes it back and closes the message. */
export function showUndoToast(title: string, onUndo: () => void, description?: string): void {
  const id = `undo-${Date.now()}`;
  toast.success(title, { id, description, duration: UNDO_VISIBLE_MS, action: <UndoButton onPress={() => { toast.dismiss(id); onUndo(); }} /> });
}

const styles = StyleSheet.create({
  button: { minHeight: 44, minWidth: 72, alignSelf: 'flex-start', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 12 },
  label: { fontSize: 15, fontWeight: '700' },
});
