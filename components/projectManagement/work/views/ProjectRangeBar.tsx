import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ProjectRangeBarProps = {
  label: string;
  /** How far the arrows move: "One week" (the default), "One month". */
  stepName?: string;
  onBack: () => void;
  onToday: () => void;
  onNext: () => void;
};

/** The time on screen, with a step back, today and a step on. */
export default function ProjectRangeBar({ label, stepName = 'One week', onBack, onToday, onNext }: ProjectRangeBarProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.bar}>
      <Text accessibilityLiveRegion="polite" numberOfLines={1} style={[styles.label, { color: colors.text }]}>{label}</Text>
      <ProjectIconButton accessibilityLabel={`${stepName} earlier`} size={44} onPress={onBack}><ChevronLeft size={20} color={colors.icon} /></ProjectIconButton>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to today" onPress={onToday} android_ripple={PROJECT_RIPPLE} style={styles.today}><Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Today</Text></Pressable>
      <ProjectIconButton accessibilityLabel={`${stepName} later`} size={44} onPress={onNext}><ChevronRight size={20} color={colors.icon} /></ProjectIconButton>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center' },
  label: { flex: 1, fontSize: 15, fontWeight: '800' },
  today: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 12, overflow: 'hidden' },
});
