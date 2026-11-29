import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bookmark } from 'lucide-react-native';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useLessonStudyLibrary } from '@/lib/hooks/useLessonStudy';
import type { LessonStudyEntry } from '@/lib/types/lessonStudy';

export function LessonStudyLibrary() {
  const library = useLessonStudyLibrary();
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState<LessonStudyEntry | null>(null);

  const handleToggle = () => {
    setOpen(!open);
    if (!open) void library.load();
  };

  const handleRemove = () => {
    if (!removing) return;
    setRemoving(null);
    void library.remove(removing);
  };

  return <View style={styles.panel}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={handleToggle} style={styles.toggle}>
      <Bookmark size={18} color={colors.accentText} /><Text style={styles.label}>Study library</Text>
    </Pressable>
    {open ? <View style={styles.body}>
      <Text style={styles.text}>Return to bookmarked lessons and review your private notes.</Text>
      {library.working && !library.page ? <ActivityIndicator accessibilityLabel="Loading study library" /> : null}
      {library.error ? <Text accessibilityRole="alert" style={styles.error}>{library.error}</Text> : null}
      {library.page || library.error ? <ELearningButton label="Refresh library" variant="secondary" isDisabled={library.working} onPress={() => void library.load()} /> : null}
      {library.page && !library.page.items.length ? <Text style={styles.text}>No study items yet.</Text> : null}
      {library.page?.items.map((item) => <View key={item.lessonId} style={styles.card}>
        {item.lesson ? <Pressable accessibilityRole="link" style={styles.link} onPress={() => router.push({
          pathname: '/eLearning/courses/[courseId]/lesson', params: { courseId: item.courseId, lessonId: item.lessonId },
        })}><Text style={styles.linkText}>{item.lesson.title}</Text></Pressable> : <Text style={styles.label}>Unavailable lesson</Text>}
        <Text style={styles.text}>{[item.lesson?.courseTitle, item.bookmarked ? 'Bookmarked' : null].filter(Boolean).join(' · ')}</Text>
        {item.note ? <Text selectable style={styles.text}>{item.note}</Text> : null}
        <ELearningButton label="Remove" variant="secondary" isDisabled={library.working} onPress={() => setRemoving(item)} />
      </View>)}
      {library.page?.cursor ? <ELearningButton label="Load more" variant="secondary" isDisabled={library.working}
        onPress={() => void library.load(library.page?.cursor ?? undefined)} /> : null}
    </View> : null}
    <CustomModal visible={removing !== null} type="danger" title="Remove this study item?" message="This removes your private note and bookmark for this lesson."
      confirmText="Remove study item" cancelText="Cancel" onClose={() => setRemoving(null)} onConfirm={handleRemove} />
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  panel: { borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  toggle: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14 },
  body: { padding: 14, gap: 9, borderTopWidth: 1, borderTopColor: colors.border },
  card: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 6 },
  link: { justifyContent: 'center', minHeight: 44 },
  linkText: { color: colors.accentText, fontWeight: '700', textDecorationLine: 'underline' },
  text: { color: colors.secondaryText, lineHeight: 20 },
  label: { color: colors.text, fontWeight: '700' },
  error: { color: colors.destructiveText },
});
