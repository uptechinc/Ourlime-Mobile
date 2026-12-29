import { Text } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

/** A quiet line in a sheet: nothing found, or what a setting means. */
export default function SheetNote({ text }: { text: string }) {
  const { colors } = useAppTheme();
  return <Text accessibilityLiveRegion="polite" style={{ paddingHorizontal: 16, paddingVertical: 12, color: colors.mutedText, fontSize: 14, lineHeight: 20 }}>{text}</Text>;
}
