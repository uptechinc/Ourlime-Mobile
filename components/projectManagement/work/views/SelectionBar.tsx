import { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Archive, CalendarDays, CircleDot, Flag, Milestone as MilestoneIcon, UserPlus, X } from 'lucide-react-native';
import { PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import type { TaskPickerKind } from '@/components/projectManagement/work/views/projectViewContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type SelectionBarProps = {
  count: number;
  /** Tasks shown now that can be chosen. */
  total: number;
  canArchive: boolean;
  onPick: (kind: TaskPickerKind) => void;
  onArchive: () => void;
  onSelectAll: () => void;
  onClear: () => void;
};

/** What can be done to the chosen tasks, at the bottom of the screen. */
export default function SelectionBar({ count, total, canArchive, onPick, onArchive, onSelectAll, onClear }: SelectionBarProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const actions: { id: string; label: string; icon: ReactNode; onPress: () => void }[] = [
    { id: 'status', label: 'Status', icon: <CircleDot size={20} color={colors.icon} />, onPress: () => onPick('status') },
    { id: 'people', label: 'People', icon: <UserPlus size={20} color={colors.icon} />, onPress: () => onPick('people') },
    { id: 'date', label: 'Date', icon: <CalendarDays size={20} color={colors.icon} />, onPress: () => onPick('dueDate') },
    { id: 'priority', label: 'Priority', icon: <Flag size={20} color={colors.icon} />, onPress: () => onPick('priority') },
    { id: 'milestone', label: 'Milestone', icon: <MilestoneIcon size={20} color={colors.icon} />, onPress: () => onPick('milestone') },
    ...(canArchive ? [{ id: 'archive', label: 'Archive', icon: <Archive size={20} color={colors.icon} />, onPress: onArchive }] : []),
  ];
  return (
    <View style={{ backgroundColor: colors.elevated, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingBottom: insets.bottom }}>
      <View style={styles.row}>
        <ProjectIconButton accessibilityLabel="Stop choosing tasks" size={44} onPress={onClear}><X size={20} color={colors.icon} /></ProjectIconButton>
        <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: colors.text, fontSize: 16, fontWeight: '800' }}>{count} chosen</Text>
        {count < total ? <Pressable accessibilityRole="button" onPress={onSelectAll} android_ripple={PROJECT_RIPPLE} style={styles.all}><Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>Select all {total}</Text></Pressable> : null}
      </View>
      <View style={styles.actions}>
        {actions.map((action) => (
          <Pressable key={action.id} accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress} android_ripple={PROJECT_RIPPLE} style={styles.action}>
            {action.icon}
            <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: colors.secondaryText, fontSize: 12, fontWeight: '600' }}>{action.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: 4, paddingRight: 8 },
  all: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, borderRadius: 12, overflow: 'hidden' },
  actions: { flexDirection: 'row', paddingHorizontal: 4, paddingBottom: 4 },
  action: { flex: 1, minWidth: 0, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: 12, overflow: 'hidden' },
});
