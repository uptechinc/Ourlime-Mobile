import { StyleSheet, Text } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

const COPYRIGHT_TEXT = 'Copyright 2027 @ Uptech Incorporated Ltd';

/** The copyright line that closes every scrolling screen. */
export default function CopyrightFooter() {
  const { colors } = useAppTheme();
  return <Text style={[styles.text, { color: colors.mutedText }]}>{COPYRIGHT_TEXT}</Text>;
}

/** The same line for screens that are dark in both themes, such as sign-in. */
export function CopyrightFooterOnDark() {
  return <Text style={[styles.text, styles.onDark]}>{COPYRIGHT_TEXT}</Text>;
}

const styles = StyleSheet.create({
  text: { width: '100%', paddingHorizontal: 16, paddingVertical: 20, fontSize: 12, lineHeight: 16, textAlign: 'center' },
  onDark: { color: 'rgba(255,255,255,0.7)' },
});
