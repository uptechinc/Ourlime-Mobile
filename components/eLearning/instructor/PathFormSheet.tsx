import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowDown, ArrowUp, Plus, Search, X } from 'lucide-react-native';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { ErrorList, FieldMessage, FormField, Segmented } from '@/components/eLearning/instructor/InstructorForm';
import { newOperationId } from '@/lib/services/AssignmentPolicy';
import { learningDepthService } from '@/lib/services/LearningDepthService';
import { PATH_DESCRIPTION_MAX, PATH_LEVELS, PATH_MAX_COURSES, PATH_MIN_COURSES, PATH_TITLE_MAX } from '@/lib/services/LearningDepthRules';
import { serverMessage } from '@/lib/services/TeachingWorkflowService';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { Course, LearningPathLevel, ManagedLearningPath } from '@/lib/types/course';

type PathFormSheetProps = {
  visible: boolean;
  /** null creates a new path. */
  path: ManagedLearningPath | null;
  /** Published catalog courses to choose from (any instructor's). */
  catalog: Course[];
  onClose: () => void;
  onSaved: (path: ManagedLearningPath) => void;
};

type Picked = { courseId: string; title: string };
const OPTION_LIMIT = 8;
const RIPPLE = { color: 'rgba(15,23,42,0.12)' };

/**
 * Create or edit a learning path (the website's PathFormModal): a title, a description, a level and 2 to 12 published
 * courses in order. The same save_learning_path call; the server checks the author and that every course is published.
 */
export default function PathFormSheet({ visible, path, catalog, onClose, onSaved }: PathFormSheetProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [level, setLevel] = useState<LearningPathLevel>('beginner');
  const [selected, setSelected] = useState<Picked[]>([]);
  const [search, setSearch] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // One operation per opened form, so a retried save never makes two paths.
  const operationRef = useRef(newOperationId('path'));

  useEffect(() => {
    if (!visible) return;
    operationRef.current = newOperationId('path');
    setTitle(path?.title ?? '');
    setDescription(path?.description ?? '');
    setLevel(PATH_LEVELS.find((entry) => entry.value === path?.level)?.value ?? 'beginner');
    setSelected(path?.courses.filter((course) => course.available).map((course) => ({ courseId: course.courseId, title: course.title })) ?? []);
    setSearch('');
    setErrors([]);
    setSaveError(null);
  }, [path, visible]);

  const options = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return catalog
      .filter((course) => course.status === 'published' && course.isPublic !== false && !selected.some((entry) => entry.courseId === course.id))
      .filter((course) => !term || course.title.toLocaleLowerCase().includes(term) || course.category.toLocaleLowerCase().includes(term))
      .slice(0, OPTION_LIMIT);
  }, [catalog, search, selected]);

  const move = (index: number, offset: number): void => {
    setSelected((current) => {
      const target = index + offset;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleSave = async (): Promise<void> => {
    const found: string[] = [];
    if (!title.trim()) found.push('Give the path a title.');
    if (selected.length < PATH_MIN_COURSES) found.push(`Add at least ${PATH_MIN_COURSES} courses.`);
    setErrors(found);
    if (found.length > 0) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      const saved = await learningDepthService.savePath({ title: title.trim(), description: description.trim(), level, courseIds: selected.map((entry) => entry.courseId) }, path?.id ?? null, operationRef.current);
      onSaved(saved);
      onClose();
    } catch (error: unknown) {
      console.error('[PathFormSheet.handleSave] Error:', error instanceof Error ? error.message : 'Unknown error');
      setSaveError(serverMessage(error, 'The learning path could not be saved. Please try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ScheduleSheet
      visible={visible}
      title={path ? 'Edit learning path' : 'New learning path'}
      description="Learners see the courses in this order, with their own progress and the next course."
      onClose={() => { if (!isSaving) onClose(); }}
      footer={<>
        <ELearningButton label="Cancel" variant="secondary" isDisabled={isSaving} onPress={onClose} />
        <ELearningButton label={path ? 'Save changes' : 'Publish path'} busyLabel="Saving…" isBusy={isSaving} onPress={() => void handleSave()} />
      </>}
    >
      <ErrorList errors={errors} title="Fix these to save" />
      <FormField label="Title" required value={title} onChange={setTitle} placeholder="e.g. Web development from scratch" maxLength={PATH_TITLE_MAX} />
      <FormField label="Description" value={description} onChange={setDescription} multiline hint="Who it is for and what they will be able to do." maxLength={PATH_DESCRIPTION_MAX} />
      <Segmented label="Level" options={PATH_LEVELS} value={level} onChange={setLevel} />

      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.label}>Courses in order ({selected.length} of {PATH_MAX_COURSES})</Text>
        {selected.length === 0 ? <Text style={styles.muted}>Add at least {PATH_MIN_COURSES} published courses.</Text> : selected.map((entry, index) => (
          <View key={entry.courseId} style={styles.row}>
            <Text style={styles.index}>{index + 1}</Text>
            <Text style={styles.rowTitle} numberOfLines={2}>{entry.title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Move ${entry.title} up`} accessibilityState={{ disabled: index === 0 }} disabled={index === 0} onPress={() => move(index, -1)} android_ripple={RIPPLE} style={[styles.iconButton, index === 0 && styles.disabled]}>
              <ArrowUp size={18} color={colors.icon} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Move ${entry.title} down`} accessibilityState={{ disabled: index === selected.length - 1 }} disabled={index === selected.length - 1} onPress={() => move(index, 1)} android_ripple={RIPPLE} style={[styles.iconButton, index === selected.length - 1 && styles.disabled]}>
              <ArrowDown size={18} color={colors.icon} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${entry.title}`} onPress={() => setSelected((current) => current.filter((item) => item.courseId !== entry.courseId))} android_ripple={RIPPLE} style={styles.iconButton}>
              <X size={18} color={colors.icon} />
            </Pressable>
          </View>
        ))}
      </View>

      {selected.length < PATH_MAX_COURSES ? (
        <View style={styles.section}>
          <Text style={styles.label}>Add a published course</Text>
          <View style={styles.searchBox}>
            <Search size={16} color={colors.mutedText} />
            <TextInput
              accessibilityLabel="Search published courses by title or category"
              value={search}
              onChangeText={setSearch}
              placeholder="Search by title or category"
              placeholderTextColor={colors.mutedText}
              style={styles.searchInput}
              autoCorrect={false}
            />
          </View>
          {options.map((course) => (
            <Pressable
              key={course.id}
              accessibilityRole="button"
              accessibilityLabel={`Add ${course.title}`}
              onPress={() => setSelected((current) => [...current, { courseId: course.id, title: course.title }])}
              android_ripple={RIPPLE}
              style={styles.option}
            >
              <View style={styles.optionCopy}>
                <Text style={styles.rowTitle} numberOfLines={2}>{course.title}</Text>
                <Text style={styles.muted} numberOfLines={1}>{[course.category, course.instructor?.name].filter(Boolean).join(' · ')}</Text>
              </View>
              <Plus size={18} color={colors.accentText} />
            </Pressable>
          ))}
          {options.length === 0 ? (
            <Text style={styles.muted}>{search.trim() ? 'No matching published course.' : 'Type a title or category to find a published course to add.'}</Text>
          ) : null}
        </View>
      ) : null}
      <FieldMessage error={saveError ?? undefined} />
    </ScheduleSheet>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  section: { gap: 8 },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  row: { minHeight: 48, paddingLeft: 10, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  index: { width: 22, color: colors.mutedText, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  rowTitle: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14, fontWeight: '600' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10, overflow: 'hidden' },
  disabled: { opacity: 0.3 },
  searchBox: { minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  searchInput: { flex: 1, minWidth: 0, paddingVertical: 10, color: colors.text, fontSize: 15 },
  option: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  optionCopy: { flex: 1, minWidth: 0, gap: 2 },
});
