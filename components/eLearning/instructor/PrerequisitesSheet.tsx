import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Plus, Search, X } from 'lucide-react-native';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { FieldMessage, Segmented } from '@/components/eLearning/instructor/InstructorForm';
import { courseService } from '@/lib/services/CourseService';
import { learningDepthService } from '@/lib/services/LearningDepthService';
import { serverMessage } from '@/lib/services/TeachingWorkflowService';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { Course, PrerequisiteLink } from '@/lib/types/course';

type PrerequisitesSheetProps = {
  visible: boolean;
  courseId: string;
  courseTitle: string;
  links: PrerequisiteLink[];
  onClose: () => void;
  onSaved: (links: PrerequisiteLink[]) => void;
};

const MAX_PREREQUISITES = 10;
const OPTION_LIMIT = 8;
const RIPPLE = { color: 'rgba(15,23,42,0.12)' };
const KINDS = [{ value: 'required', label: 'Required' }, { value: 'recommended', label: 'Recommended' }] as const;

/**
 * The published courses this one builds on (web PrerequisitesModal). Required ones block enrollment until completed
 * (the server checks, and refuses loops); recommended ones are only shown to learners.
 */
export default function PrerequisitesSheet({ visible, courseId, courseTitle, links: savedLinks, onClose, onSaved }: PrerequisitesSheetProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [links, setLinks] = useState<PrerequisiteLink[]>(savedLinks);
  const [catalog, setCatalog] = useState<Course[] | null>(null);
  const [hasCatalogError, setHasCatalogError] = useState(false);
  const [search, setSearch] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Each opening starts from what is saved; a refresh of the course behind the sheet never drops unsaved choices.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setLinks(savedLinks);
      setSearch('');
      setError(null);
    }
  }

  const loadCatalog = useCallback(async () => {
    setHasCatalogError(false);
    try {
      setCatalog(await courseService.getCourses());
    } catch (loadError: unknown) {
      console.error('[PrerequisitesSheet.loadCatalog] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
      setHasCatalogError(true);
    }
  }, []);

  useEffect(() => { if (visible && catalog === null) void loadCatalog(); }, [catalog, loadCatalog, visible]);

  const options = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return (catalog ?? [])
      .filter((course) => course.id !== courseId && course.status === 'published' && !links.some((link) => link.courseId === course.id))
      .filter((course) => !term || course.title.toLocaleLowerCase().includes(term) || course.category.toLocaleLowerCase().includes(term))
      .slice(0, OPTION_LIMIT);
  }, [catalog, courseId, links, search]);

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      onSaved(await learningDepthService.setPrerequisites(courseId, links.map((link) => ({ courseId: link.courseId, required: link.required }))));
      onClose();
    } catch (saveError: unknown) {
      console.error('[PrerequisitesSheet.handleSave] Error:', saveError instanceof Error ? saveError.message : 'Unknown error');
      setError(serverMessage(saveError, 'These courses could not be saved. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ScheduleSheet
      visible={visible}
      title="Courses to take first"
      description={`What learners should finish before "${courseTitle}".`}
      onClose={() => { if (!isSaving) onClose(); }}
      footer={<>
        {/* Above the buttons, so a refused save is seen however far the list is scrolled. */}
        {error ? <View style={styles.footerError}><FieldMessage error={error} /></View> : null}
        <ELearningButton label="Cancel" variant="secondary" isDisabled={isSaving} onPress={onClose} />
        <ELearningButton label="Save" busyLabel="Saving…" isBusy={isSaving} onPress={() => void handleSave()} />
      </>}
    >
      {links.length === 0 ? <Text style={styles.empty}>None yet: anyone can enroll.</Text> : links.map((link) => (
        <View key={link.courseId} style={styles.link}>
          <View style={styles.linkHead}>
            <Text style={styles.rowTitle} numberOfLines={2}>{link.title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${link.title}`} onPress={() => setLinks((current) => current.filter((entry) => entry.courseId !== link.courseId))} android_ripple={RIPPLE} style={styles.iconButton}>
              <X size={18} color={colors.icon} />
            </Pressable>
          </View>
          <Segmented
            options={KINDS}
            value={link.required ? 'required' : 'recommended'}
            onChange={(value) => setLinks((current) => current.map((entry) => (entry.courseId === link.courseId ? { ...entry, required: value === 'required' } : entry)))}
          />
        </View>
      ))}
      {links.length > 0 ? <Text style={styles.muted}>Required courses must be finished before a learner can enroll. Recommended ones are only suggested.</Text> : null}

      {links.length >= MAX_PREREQUISITES ? <Text style={styles.muted}>A course can have at most {MAX_PREREQUISITES} courses to take first.</Text> : (
        <View style={styles.section}>
          <Text style={styles.label}>Add a published course</Text>
          <View style={styles.searchBox}>
            <Search size={16} color={colors.mutedText} />
            <TextInput accessibilityLabel="Search published courses by title or category" value={search} onChangeText={setSearch} placeholder="Search by title or category" placeholderTextColor={colors.mutedText} autoCorrect={false} style={styles.searchInput} />
          </View>
          {hasCatalogError ? (
            <>
              <FieldMessage error="The courses could not load. Check your connection." />
              <ELearningButton label="Try again" variant="secondary" onPress={() => void loadCatalog()} />
            </>
          ) : catalog === null ? <ActivityIndicator accessibilityLabel="Loading courses" color={colors.accent} /> : options.length === 0 ? (
            <Text style={styles.muted}>No matching published course.</Text>
          ) : options.map((course) => (
            <Pressable key={course.id} accessibilityRole="button" accessibilityLabel={`Add ${course.title}`} onPress={() => setLinks((current) => [...current, { courseId: course.id, title: course.title, required: true }])} android_ripple={RIPPLE} style={styles.option}>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle} numberOfLines={2}>{course.title}</Text>
                <Text style={styles.muted} numberOfLines={1}>{[course.category, course.instructor.name].filter(Boolean).join(' · ')}</Text>
              </View>
              <Plus size={18} color={colors.accentText} />
            </Pressable>
          ))}
        </View>
      )}
    </ScheduleSheet>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  footerError: { width: '100%' },
  section: { gap: 8 },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  empty: { color: colors.mutedText, fontSize: 14, lineHeight: 20, padding: 14, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  link: { padding: 10, gap: 6, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  linkHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowTitle: { flex: 1, minWidth: 0, color: colors.text, fontSize: 15, fontWeight: '700' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, overflow: 'hidden' },
  searchBox: { minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 10, color: colors.text, fontSize: 15 },
  option: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  optionCopy: { flex: 1, minWidth: 0, gap: 2 },
  optionTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
