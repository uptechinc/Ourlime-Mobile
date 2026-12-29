import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { PROJECT_GUTTER, PROJECT_RIPPLE, ProjectRefScrollView } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectViewId } from '@/lib/services/ProjectViewPreferenceService';

type ProjectViewBarProps = {
  views: readonly { id: ProjectViewId; label: string }[];
  value: ProjectViewId;
  /** The open record's name (Files, People…); it takes the place of "More". */
  moreLabel: string;
  onChange: (view: ProjectViewId) => void;
  onOpenMore: () => void;
};

/** One line of views that scrolls sideways; the project's records stay in reach at its end. */
export default function ProjectViewBar({ views, value, moreLabel, onChange, onOpenMore }: ProjectViewBarProps) {
  const { colors } = useAppTheme();
  const scrollRef = useRef<ScrollView | null>(null);
  const offsets = useRef(new Map<string, number>());
  const isMore = !views.some((view) => view.id === value);

  useEffect(() => {
    const offset = offsets.current.get(value);
    if (offset !== undefined) scrollRef.current?.scrollTo({ x: Math.max(0, offset - PROJECT_GUTTER * 3), animated: true });
  }, [value]);

  const tab = (id: string, label: string, isSelected: boolean, onPress: () => void) => (
    // Remounted when its selection changes: Android can stop drawing the label otherwise.
    <View key={`${id}:${isSelected ? 'on' : 'off'}`} onLayout={(event) => { offsets.current.set(id, event.nativeEvent.layout.x); }}>
      <Pressable accessibilityRole={id === 'more' ? 'button' : 'tab'} accessibilityLabel={id === 'more' && isSelected ? `${label}. More views` : label} accessibilityState={{ selected: isSelected }} onPress={onPress} android_ripple={PROJECT_RIPPLE} style={[styles.tab, { borderBottomColor: isSelected ? colors.accent : 'transparent' }]}>
        <Text numberOfLines={1} style={{ maxWidth: id === 'more' ? 120 : undefined, color: isSelected ? colors.text : colors.mutedText, fontSize: 15, fontWeight: isSelected ? '700' : '600' }}>{label}</Text>
        {id === 'more' ? <ChevronDown size={16} color={isSelected ? colors.text : colors.mutedText} /> : null}
      </Pressable>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
      <View style={{ flex: 1 }}>
        <ProjectRefScrollView scrollRef={scrollRef} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="tablist" accessibilityLabel="Project views" contentContainerStyle={styles.bar}>
          {views.map((view) => tab(view.id, view.label, view.id === value, () => onChange(view.id)))}
        </ProjectRefScrollView>
      </View>
      <View style={{ borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border }}>{tab('more', isMore ? moreLabel : 'More', isMore, onOpenMore)}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { paddingHorizontal: 4 },
  tab: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderBottomWidth: 2 },
});
