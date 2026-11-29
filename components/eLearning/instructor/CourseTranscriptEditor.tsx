import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { FormField, FieldMessage } from '@/components/eLearning/instructor/InstructorForm';
import { instructorService } from '@/lib/services/InstructorService';
import type { InstructorLesson } from '@/lib/types/instructor';

type CourseTranscriptEditorProps = { courseId: string; lesson: InstructorLesson; onClose: () => void; onSaved: () => void };

export default function CourseTranscriptEditor({ courseId, lesson, onClose, onSaved }: CourseTranscriptEditorProps) {
  const { colors } = useAppTheme();
  const [draft, setDraft] = useState(lesson.transcript ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const running = useRef(false);
  async function handleSave() {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    setError('');
    try {
      await instructorService.correctTranscript(courseId, lesson.id, lesson.transcript ?? '', draft);
      onSaved();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The transcript could not be saved.');
    } finally {
      running.current = false;
      setSaving(false);
    }
  }
  return <ScheduleSheet title="Edit video transcript" description={lesson.title} visible onClose={() => { if (!saving) onClose(); }}>
    <View style={{ gap: 12 }}>
      <Text style={{ color: colors.secondaryText }}>Use plain text for a readable transcript, or paste WebVTT for timed captions. Start with WEBVTT and leave a blank line before each cue.</Text>
      <FormField label="Video transcript" value={draft} onChange={setDraft} multiline maxLength={16_000} />
      {error ? <FieldMessage error={error} /> : null}
      <ELearningButton label="Save transcript" isBusy={saving} isDisabled={draft.trim() === (lesson.transcript ?? '')} onPress={() => void handleSave()} />
    </View>
  </ScheduleSheet>;
}
