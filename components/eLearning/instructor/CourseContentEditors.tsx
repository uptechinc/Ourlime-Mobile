import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, RotateCcw } from 'lucide-react-native';
import RichBlogContent from '@/components/blog/RichBlogContent';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import { FieldMessage, FormField, Segmented } from '@/components/eLearning/instructor/InstructorForm';
import { ELearningButton, ELEARNING_ACTION_GREEN, ELEARNING_GUTTER, StickyActionBar } from '@/components/eLearning/ELearningParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { instructorService } from '@/lib/services/InstructorService';
import type { EditorLesson, EditorModule, EditorQuestion } from '@/lib/types/courseEditor';

const RIPPLE = { color: 'rgba(15,23,42,0.12)' };
const sameQuestions = (a: EditorQuestion[], b: EditorQuestion[]): boolean => JSON.stringify(a) === JSON.stringify(b);
const optionLetter = (index: number): string => String.fromCharCode(65 + index);
const saveMessage = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);

type EditorFrameProps = {
  width: number;
  dirty: boolean;
  saving: boolean;
  error: string;
  notice: string;
  onSave: () => void;
  onDiscard: () => void;
  onReload: () => void;
  children: ReactNode;
};

/** Scrolling form with the Discard / Save bar pinned above the keyboard. */
function EditorFrame({ width, dirty, saving, error, notice, onSave, onDiscard, onReload, children }: EditorFrameProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <KeyboardSafeView style={styles.flex}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={[styles.column, { width }]}>
          {children}
          {error ? (
            <View style={styles.errorBox}>
              <FieldMessage error={error} />
              <Pressable accessibilityRole="button" onPress={onReload} android_ripple={RIPPLE} style={styles.inlineButton}>
                <RotateCcw size={16} color={colors.accentText} /><Text style={styles.inlineButtonText}>Reload the course</Text>
              </Pressable>
            </View>
          ) : null}
          {notice && !dirty ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
        </View>
      </ScrollView>
      <StickyActionBar note={dirty ? 'Unsaved changes' : 'All changes saved'}>
        <ELearningButton label="Discard" variant="secondary" isDisabled={!dirty || saving} onPress={onDiscard} style={styles.flex} />
        <ELearningButton label="Save" busyLabel="Saving…" isBusy={saving} isDisabled={!dirty} onPress={onSave} style={styles.flex} />
      </StickyActionBar>
    </KeyboardSafeView>
  );
}

type ModuleEditorProps = {
  courseId: string;
  courseModule: EditorModule;
  savedNotice: string;
  width: number;
  onSaved: (next: EditorModule) => void;
  onDirtyChange: (dirty: boolean) => void;
  onReload: () => void;
};

/** A module's title and description (editor_save_module). */
export function ModuleEditor({ courseId, courseModule, savedNotice, width, onSaved, onDirtyChange, onReload }: ModuleEditorProps) {
  const [title, setTitle] = useState(courseModule.title);
  const [description, setDescription] = useState(courseModule.description);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const dirty = title !== courseModule.title || description !== courseModule.description;
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

  const save = async () => {
    if (!title.trim()) { setError('Give the module a title.'); return; }
    setSaving(true);
    setError('');
    try {
      const revision = await instructorService.saveEditorModule(courseId, courseModule.id, courseModule.revision, title.trim(), description.trim());
      setNotice(savedNotice);
      onSaved({ ...courseModule, title: title.trim(), description: description.trim(), revision });
    } catch (saveError: unknown) {
      console.warn('[ModuleEditor.save] Error:', saveError instanceof Error ? saveError.message : 'Unknown error');
      setError(saveMessage(saveError, 'The module could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <EditorFrame width={width} dirty={dirty} saving={saving} error={error} notice={notice} onSave={() => void save()}
      onDiscard={() => { setTitle(courseModule.title); setDescription(courseModule.description); setError(''); }} onReload={onReload}>
      <FormField label="Module title" value={title} onChange={setTitle} required maxLength={200} />
      <FormField label="Description" value={description} onChange={setDescription} multiline maxLength={5000} />
    </EditorFrame>
  );
}

type LessonEditorProps = {
  courseId: string;
  lesson: EditorLesson;
  savedNotice: string;
  width: number;
  onSaved: (next: EditorLesson) => void;
  onDirtyChange: (dirty: boolean) => void;
  onReload: () => void;
};

/**
 * One lesson (editor_save_lesson): title, description, and either its text (HTML, with a Read view showing it as
 * learners do) or its quiz questions, options, right answers and explanations. Video and file lessons keep their
 * media; only their title and description change here.
 */
export function LessonEditor({ courseId, lesson, savedNotice, width, onSaved, onDirtyChange, onReload }: LessonEditorProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [title, setTitle] = useState(lesson.title);
  const [description, setDescription] = useState(lesson.description);
  const [content, setContent] = useState(lesson.content);
  const [questions, setQuestions] = useState<EditorQuestion[]>(lesson.questions);
  const [mode, setMode] = useState<'read' | 'edit'>('read');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const isQuiz = lesson.type === 'quiz';
  const editsBody = lesson.type === 'text' || (!isQuiz && lesson.content !== '');
  const dirty = title !== lesson.title || description !== lesson.description || content !== lesson.content || !sameQuestions(questions, lesson.questions);
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

  const updateQuestion = (index: number, change: Partial<EditorQuestion>) => setQuestions((current) => current.map((question, at) => (at === index ? { ...question, ...change } : question)));
  const discard = () => { setTitle(lesson.title); setDescription(lesson.description); setContent(lesson.content); setQuestions(lesson.questions); setError(''); };

  const save = async () => {
    if (!title.trim()) { setError('Give the lesson a title.'); return; }
    if (lesson.type === 'text' && !content.trim()) { setError('A written lesson needs some text.'); return; }
    if (isQuiz) {
      const blank = questions.findIndex((question) => !question.title.trim() || question.options.some((option) => !option.trim()));
      if (blank >= 0) { setError(`Fill in question ${blank + 1} and all of its options.`); return; }
      const missing = questions.findIndex((question) => question.correctIndex === null);
      if (missing >= 0) { setError(`Choose the right answer for question ${missing + 1}.`); return; }
    }
    setSaving(true);
    setError('');
    try {
      const trimmedQuestions = questions.map((question) => ({ ...question, title: question.title.trim(), options: question.options.map((option) => option.trim()), explanation: question.explanation.trim() }));
      const revision = await instructorService.saveEditorLesson(courseId, lesson.id, lesson.revision, {
        title: title.trim(), description: description.trim(),
        ...(isQuiz ? { questions: trimmedQuestions } : { content }),
      });
      setNotice(savedNotice);
      onSaved({
        ...lesson, title: title.trim(), description: description.trim(), revision,
        content: isQuiz ? lesson.content : content, questions: isQuiz ? trimmedQuestions : lesson.questions,
      });
    } catch (saveError: unknown) {
      console.warn('[LessonEditor.save] Error:', saveError instanceof Error ? saveError.message : 'Unknown error');
      setError(saveMessage(saveError, 'The lesson could not be saved.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <EditorFrame width={width} dirty={dirty} saving={saving} error={error} notice={notice} onSave={() => void save()} onDiscard={discard} onReload={onReload}>
      <FormField label="Title" value={title} onChange={setTitle} required maxLength={200} />
      <FormField label="Short description" value={description} onChange={setDescription} multiline maxLength={5000} />

      {editsBody ? (
        <View style={styles.field}>
          <Segmented label="Lesson text" options={[{ value: 'read', label: 'Read' }, { value: 'edit', label: 'Edit' }]} value={mode} onChange={setMode} />
          {mode === 'read' ? (
            <View accessibilityLabel="Lesson as learners see it" style={styles.preview}>
              {content.trim() ? <RichBlogContent content={content} /> : <Text style={styles.muted}>This lesson has no text yet. Switch to Edit to write it.</Text>}
            </View>
          ) : (
            <>
              <TextInput accessibilityLabel="Lesson text (HTML)" value={content} onChangeText={setContent} multiline maxLength={100_000}
                autoCapitalize="none" autoCorrect={false} textAlignVertical="top" style={[styles.input, styles.code]} />
              <Text style={styles.hint}>HTML: headings, paragraphs, lists, tables, links and code blocks. Switch to Read to check how it looks.</Text>
            </>
          )}
        </View>
      ) : !isQuiz ? (
        <Text style={styles.note}>The video or file in this lesson stays as it is. Only its title and description change here.</Text>
      ) : null}

      {isQuiz ? (
        <View style={styles.field}>
          {lesson.answered ? (
            <Text style={styles.warning}>Learners have already answered this quiz. You can reword questions, options and explanations here. To change which answer is right, or add or remove questions, use the answer-key correction so their scores are recalculated.</Text>
          ) : null}
          {questions.map((question, index) => (
            <View key={question.id} style={styles.card}>
              <Text accessibilityRole="header" style={styles.eyebrow}>Question {index + 1}</Text>
              <View style={styles.field}>
                <Text style={styles.label}>Question <Text style={styles.required}>*</Text></Text>
                <TextInput accessibilityLabel={`Question ${index + 1} text`} value={question.title} onChangeText={(value) => updateQuestion(index, { title: value })}
                  multiline maxLength={2000} style={[styles.input, styles.shortMultiline]} />
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Options</Text>
                <Text style={styles.hint}>{lesson.answered ? 'The right answer is locked because learners have answered.' : 'Tap the circle next to the right answer.'}</Text>
                {question.options.map((option, optionIndex) => {
                  const isCorrect = question.correctIndex === optionIndex;
                  return (
                    <View key={optionIndex} style={[styles.optionRow, isCorrect && styles.optionRowCorrect]}>
                      <Pressable accessibilityRole="radio" accessibilityLabel={`Option ${optionLetter(optionIndex)} is the right answer`} accessibilityState={{ checked: isCorrect, disabled: lesson.answered }}
                        disabled={lesson.answered} onPress={() => updateQuestion(index, { correctIndex: optionIndex })} style={styles.radioHit}>
                        <View style={[styles.radio, isCorrect && styles.radioChecked]}>{isCorrect ? <Check size={14} color="#ffffff" strokeWidth={3} /> : null}</View>
                      </Pressable>
                      <TextInput accessibilityLabel={`Question ${index + 1} option ${optionLetter(optionIndex)}`} value={option} maxLength={500} multiline
                        onChangeText={(value) => updateQuestion(index, { options: question.options.map((item, at) => (at === optionIndex ? value : item)) })} style={styles.optionInput} />
                      {isCorrect ? <Text style={styles.correctTag}>Right</Text> : null}
                    </View>
                  );
                })}
              </View>
              <View style={styles.field}>
                <Text style={styles.label}>Explanation shown after answering</Text>
                <TextInput accessibilityLabel={`Question ${index + 1} explanation`} value={question.explanation} onChangeText={(value) => updateQuestion(index, { explanation: value })}
                  multiline maxLength={2000} style={[styles.input, styles.shortMultiline]} />
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </EditorFrame>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  scroll: { alignItems: 'center', paddingBottom: 24 },
  column: { padding: ELEARNING_GUTTER, gap: 16 },
  field: { gap: 8 },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  required: { color: colors.destructiveText },
  hint: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  muted: { color: colors.mutedText, fontSize: 14 },
  note: { padding: 12, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.control, color: colors.secondaryText, fontSize: 13, lineHeight: 19 },
  warning: { padding: 12, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.warningBorder, backgroundColor: colors.warningSurface, color: colors.warningText, fontSize: 13, lineHeight: 19 },
  notice: { padding: 12, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.successBorder, backgroundColor: colors.successSurface, color: colors.successText, fontSize: 14, lineHeight: 20 },
  preview: { padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  card: { padding: 14, gap: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  eyebrow: { color: colors.mutedText, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 16 },
  shortMultiline: { minHeight: 72, textAlignVertical: 'top' },
  code: { minHeight: 320, fontFamily: 'monospace', fontSize: 13, lineHeight: 19 },
  optionRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 6, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input },
  optionRowCorrect: { borderColor: ELEARNING_ACTION_GREEN, backgroundColor: colors.successSurface },
  radioHit: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 2, borderColor: colors.mutedText, backgroundColor: colors.surface },
  radioChecked: { borderColor: ELEARNING_ACTION_GREEN, backgroundColor: ELEARNING_ACTION_GREEN },
  optionInput: { flex: 1, minWidth: 0, minHeight: 48, paddingVertical: 10, color: colors.text, fontSize: 16 },
  correctTag: { color: colors.successText, fontSize: 12, fontWeight: '800' },
  errorBox: { gap: 6 },
  inlineButton: { minHeight: 44, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4, overflow: 'hidden', borderRadius: 8 },
  inlineButtonText: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
});
