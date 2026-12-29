import { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus } from 'lucide-react-native';
import { PROJECT_ACTION_GREEN, PROJECT_GUTTER } from '@/components/projectManagement/ProjectUiParts';

type NewTaskButtonProps = { onPress: () => void };

/** The round button over every task view. It steps aside while someone types. */
export default function NewTaskButton({ onPress }: NewTaskButtonProps) {
  const insets = useSafeAreaInsets();
  const [isTyping, setIsTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setIsTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setIsTyping(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  if (isTyping) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="New task" onPress={onPress} android_ripple={{ color: 'rgba(255,255,255,0.24)' }} style={[styles.button, { bottom: PROJECT_GUTTER + insets.bottom }]}>
      <Plus size={24} color="#ffffff" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', right: PROJECT_GUTTER, width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: PROJECT_ACTION_GREEN, elevation: 4 },
});
