import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ProjectRangeBarProps = { label: string; onBack: () => void; onToday: () => void; onNext: () => void };

/** The weeks on screen, with a week back, this week and a week on. */
export default function ProjectRangeBar({ label, onBack, onToday, onNext }: ProjectRangeBarProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.bar}>
      <Text accessibilityLiveRegion="polite" numberOfLines={1} style={[styles.label, { color: colors.text }]}>{label}</Text>
      <ProjectIconButton accessibilityLabel="One week earlier" size={44} onPress={onBack}><ChevronLeft size={20} color={colors.icon} /></ProjectIconButton>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to this week" onPress={onToday} android_ripple={PROJECT_RIPPLE} style={styles.today}><Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Today</Text></Pressable>
      <ProjectIconButton accessibilityLabel="One week later" size={44} onPress={onNext}><ChevronRight size={20} color={colors.icon} /></ProjectIconButton>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center' },
  label: { flex: 1, fontSize: 15, fontWeight: '800' },
  today: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 12, overflow: 'hidden' },
});
