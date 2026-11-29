import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Bookmark } from 'lucide-react-native';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useLessonStudy } from '@/lib/hooks/useLessonStudy';
import { STUDY_NOTE_LIMIT } from '@/lib/types/lessonStudy';

type LessonStudyPanelProps = { courseId: string; lessonId: string };

export function LessonStudyPanel({ courseId, lessonId }: LessonStudyPanelProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const study = useLessonStudy(courseId, lessonId);
  const [open, setOpen] = useState(false);

  const handleToggle = () => {
    setOpen(!open);
    if (!open && !study.item) void study.load();
  };

  return <View style={styles.panel}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={handleToggle} style={styles.toggle}>
      <Bookmark size={18} color={colors.accentText} fill={study.item?.bookmarked ? colors.successSurface : 'none'} />
      <Text style={styles.label}>Notes and bookmark{study.item?.bookmarked ? ' · Bookmarked' : ''}</Text>
    </Pressable>
    {open ? <View style={styles.body}>
      <Text style={styles.bodyText}>Your notes and bookmarks are saved privately in My Learning.</Text>
      {study.working && !study.item ? <ActivityIndicator accessibilityLabel="Loading study item" /> : null}
      {study.error ? <>
        <Text accessibilityRole="alert" style={styles.error}>{study.error}</Text>
        <ELearningButton label={study.item ? 'Reload saved version' : 'Try again'} variant="secondary" isDisabled={study.working} onPress={() => void study.load()} />
      </> : null}
      {study.item ? <>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: study.bookmarked, disabled: study.working }}
          accessibilityLabel="Bookmark lesson" disabled={study.working} onPress={() => study.setBookmarked(!study.bookmarked)} style={styles.choice}>
          <Text style={styles.label}>{study.bookmarked ? '☑' : '☐'} Bookmark lesson</Text>
        </Pressable>
        <Text style={styles.label}>Private note</Text>
        <TextInput accessibilityLabel="Private note" multiline textAlignVertical="top" style={styles.input}
          editable={!study.working} maxLength={STUDY_NOTE_LIMIT} value={study.note} onChangeText={study.setNote} />
        <ELearningButton label="Save study item" isBusy={study.working} isDisabled={!study.dirty} onPress={() => void study.save()} />
        {study.saved ? <Text accessibilityLiveRegion="polite" style={styles.label}>Saved privately.</Text> : null}
      </> : null}
    </View> : null}
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  panel: { borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  toggle: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14 },
  body: { gap: 9, padding: 14, borderTopWidth: 1, borderTopColor: colors.border },
  bodyText: { color: colors.secondaryText, lineHeight: 20 },
  label: { color: colors.text, fontWeight: '700' },
  input: { minHeight: 100, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, backgroundColor: colors.input, color: colors.text },
  choice: { minHeight: 44, justifyContent: 'center' },
  error: { color: colors.destructiveText },
});
