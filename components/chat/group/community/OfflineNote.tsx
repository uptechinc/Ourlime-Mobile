import { Pressable, Text } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type OfflineNoteProps = { message: string; onRetry: () => void };

/** Above a saved list that could not be updated. */
export default function OfflineNote({ message, onRetry }: OfflineNoteProps) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${message} Tap to try again.`} onPress={onRetry} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.warningSurface }}>
      <Text style={{ color: colors.warningText, fontSize: 13, fontWeight: '600' }}>{message} Tap to try again.</Text>
    </Pressable>
  );
}
