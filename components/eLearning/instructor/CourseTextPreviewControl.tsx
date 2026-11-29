import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { FieldMessage } from '@/components/eLearning/instructor/InstructorForm';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useCourseTextPreview } from '@/lib/hooks/useCourseTextPreview';
import type { CourseTextPreviewState } from '@/lib/types/courseTextPreview';

type CourseTextPreviewControlProps = { courseId: string; lessonId: string; title: string; canEnable: boolean; preview: CourseTextPreviewState };

export function CourseTextPreviewControl({ courseId, lessonId, title, canEnable, preview }: CourseTextPreviewControlProps) {
  const { colors } = useAppTheme();
  const [show, setShow] = useState(false);
  const form = useCourseTextPreview(courseId, lessonId, preview);
  return <View style={{ gap: 8 }}>
    <ELearningButton label={`Catalog preview · ${form.preview.selected ? 'On' : 'Off'}`} variant="secondary" onPress={() => setShow(!show)}
      accessibilityLabel={`${show ? 'Hide' : 'Edit'} catalog preview for ${title}`} />
    {show ? <View style={{ gap: 8 }}>
      <Text style={{ color: colors.secondaryText }}>Signed-in members can read this lesson before enrolling while the course is public and published.</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: colors.text, flex: 1 }}>Allow a catalog preview</Text>
        <Switch value={form.selected} onValueChange={form.change} disabled={form.busy || (!canEnable && !form.selected)} accessibilityLabel={`Allow a catalog preview for ${title}`} />
      </View>
      <ELearningButton label="Save preview setting" variant="secondary" onPress={() => void form.save()}
        isBusy={form.busy} isDisabled={form.selected === form.preview.selected} />
      {form.error ? <FieldMessage error={form.error} /> : null}
      {form.saved ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{form.preview.selected ? 'Catalog preview enabled.' : 'Catalog preview removed.'}</Text> : null}
    </View> : null}
  </View>;
}
