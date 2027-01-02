import { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, TouchableOpacity } from 'react-native';
import { TextSelect } from 'lucide-react-native';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { htmlToPlainText } from '@/lib/utils/htmlUtils';

type LessonTextSheetProps = { html?: string; text?: string };

/**
 * "Select text" under a lesson, on iPhone and iPad only: there, a long press on the page copies a whole paragraph, and
 * only a text field lets the reader pick some of the words. Android selects any part on the page itself.
 */
export default function LessonTextSheet({ html, text }: LessonTextSheetProps) {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  const plainText = useMemo(() => (Platform.OS === 'ios' ? (html ? htmlToPlainText(html) : text ?? '').trim() : ''), [html, text]);
  if (!plainText) return null;
  return (
    <>
      <TouchableOpacity accessibilityRole="button" accessibilityHint="Opens the lesson text so you can copy part of it" onPress={() => setIsOpen(true)} style={styles.button}>
        <TextSelect size={16} color={colors.accentText} />
        <Text style={[styles.buttonText, { color: colors.accentText }]}>Select text</Text>
      </TouchableOpacity>
      <ScheduleSheet visible={isOpen} title="Select text" description="Press and hold a word, then drag to choose what to copy." onClose={() => setIsOpen(false)}>
        <TextInput multiline editable={false} scrollEnabled={false} value={plainText} accessibilityLabel="Lesson text" style={[styles.text, { color: colors.text }]} />
      </ScheduleSheet>
    </>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttonText: { fontSize: 14, fontWeight: '700' },
  text: { fontSize: 16, lineHeight: 25, paddingTop: 0, paddingBottom: 12 },
});
