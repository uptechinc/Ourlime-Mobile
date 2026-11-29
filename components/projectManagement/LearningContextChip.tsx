import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { GraduationCap } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectLifecycleImpact } from '@/lib/hooks/useProjectLifecycleImpact';

/**
 * Round 3 (EPROJECTS_LEARNING_CONTEXT): the course and assignment an assignment plan belongs to. The server returns it
 * only to the learner who owns the plan while they are enrolled; everyone else (other members included) sees nothing.
 */
export default function LearningContextChip({ projectId }: { projectId: string }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { state } = useProjectLifecycleImpact(projectId);
  const context = state?.features.learningContext ? state.learningContext : null;
  if (!context) return null;
  return (
    <Pressable
      onPress={() => router.push(`/eLearning/courses/${context.courseId}`)}
      android_ripple={{ color: 'rgba(15,23,42,0.12)' }}
      accessibilityRole="link"
      accessibilityLabel={`For ${context.assignmentTitle} in ${context.courseTitle}. Opens the course. Only you see this.`}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control, padding: 10, overflow: 'hidden' }}
    >
      <GraduationCap size={16} color={colors.text} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: colors.text, fontSize: 13 }}>For <Text style={{ fontWeight: '800' }}>{context.assignmentTitle}</Text> in <Text style={{ fontWeight: '800', textDecorationLine: 'underline' }}>{context.courseTitle}</Text></Text>
        <Text style={{ color: colors.mutedText, fontSize: 12 }}>Only you see this. Other members do not see the course.</Text>
      </View>
    </Pressable>
  );
}
