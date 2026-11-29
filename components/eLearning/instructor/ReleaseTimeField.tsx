import { Text, View } from 'react-native';
import DateTimeField from '@/components/ui/DateTimeField';
import { FieldMessage } from '@/components/eLearning/instructor/InstructorForm';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { courseReleaseMs, COURSE_RELEASE_MAX_AHEAD_MS } from '@/lib/types/courseDraft';
import { releaseFieldNote } from '@/lib/helpers/courseReleaseEditor';

type ReleaseTimeFieldProps = {
  target: 'module' | 'lesson';
  /** Names the module or lesson for screen readers ("Module 1", "Lesson 2 · Budgets"). */
  name: string;
  /** ISO 8601 or null. */
  value: string | null | undefined;
  /** For a lesson: its module's time, because the lesson opens at the later of the two. */
  moduleValue?: string | null;
  /** A problem the server would refuse, shown under the field. */
  error?: string;
  onChange: (value: string | null) => void;
};

/**
 * The optional "Opens" date and time of a module or lesson in Create course (Curriculum), in this device's time zone.
 * After publishing, the same times are edited on the course's Release schedule card.
 */
export default function ReleaseTimeField({ target, name, value, moduleValue, error, onChange }: ReleaseTimeFieldProps) {
  const { colors } = useAppTheme();
  const time = courseReleaseMs(value);
  const now = Date.now();
  const note = releaseFieldNote(target, value, moduleValue, now);
  const help = target === 'module'
    ? 'Learners see this module’s lesson titles but not their content until it opens.'
    : 'Learners see this lesson’s title but not its content until it opens.';
  return (
    <View style={{ gap: 4 }} accessibilityLabel={`${target === 'module' ? 'Module' : 'Lesson'} opening time for ${name}`}>
      <DateTimeField label={target === 'module' ? 'Module opens (optional)' : 'Lesson opens (optional)'} mode="datetime"
        value={time === null ? null : new Date(time)} placeholder={target === 'module' ? 'Opens when published' : 'Opens with its module'}
        maximumDate={new Date(now + COURSE_RELEASE_MAX_AHEAD_MS)}
        onChange={(date) => onChange(date.toISOString())} onClear={time === null ? undefined : () => onChange(null)} />
      <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>{note}</Text>
      <Text style={{ color: colors.secondaryText, fontSize: 12 }}>{help}</Text>
      <FieldMessage error={error} />
    </View>
  );
}
