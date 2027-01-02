import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowDownUp, Layers, ListFilter, Search, X } from 'lucide-react-native';
import { PROJECT_ACTION_GREEN, PROJECT_GUTTER, PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import type { ProjectViewContext } from '@/components/projectManagement/work/views/projectViewContext';
import FilterSheet, { readMultiFilter, readSingleFilter, type AnyFilterGroup, type FilterGroup, type FilterOption, type FilterValues } from '@/components/ui/FilterSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { DUE_CHOICES, EMPTY_TASK_FILTER, PRIORITY_NAMES, projectTaskFilterRules, type ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import { TASK_GROUPINGS, type TaskGroupBy } from '@/lib/services/ProjectTaskGroupRules';
import { TASK_SORTS, type TaskSortBy } from '@/lib/services/ProjectTaskOrderRules';
import type { Priority } from '@/lib/types/project';

type ProjectTaskToolbarProps = {
  context: ProjectViewContext;
  filter: ProjectTaskFilter;
  onChangeFilter: (filter: ProjectTaskFilter) => void;
  /** Left out where grouping means nothing (calendar, timeline). */
  groupBy?: TaskGroupBy;
  onChangeGroupBy?: (groupBy: TaskGroupBy) => void;
  /** Only the list can be sorted. */
  sortBy?: TaskSortBy;
  onChangeSortBy?: (sortBy: TaskSortBy) => void;
};
const ANY = 'any';
const SHEET_GONE_MS = 60;

/**
 * Redraws the list a few frames after its sheet closed. In the same frame, Android would try to move the removed sheet
 * once for every icon of the new list and log an error each time, which froze the screen for half a second.
 */
const applyOnceClosed = (change: () => void): void => { setTimeout(change, SHEET_GONE_MS); };
const PRIORITIES: readonly Priority[] = ['urgent', 'high', 'medium', 'low'];

/** Search, one Filter button, and Group and Sort where they mean something; each picked value is a chip that takes it off. */
export default function ProjectTaskToolbar({ context, filter, onChangeFilter, groupBy, onChangeGroupBy, sortBy, onChangeSortBy }: ProjectTaskToolbarProps) {
  const { colors } = useAppTheme();
  const [isFiltering, setIsFiltering] = useState(false);
  const [isGrouping, setIsGrouping] = useState(false);
  const [isSorting, setIsSorting] = useState(false);
  const { source, memberById, milestoneNameOf, milestones, tasks } = context;
  const picked = projectTaskFilterRules.pickedCount(filter);
  const chips = projectTaskFilterRules.chips(filter, {
    workflow: source.workflow, milestoneName: milestoneNameOf,
    personName: (userId) => (userId === source.currentUserId ? 'Mine' : memberById.get(userId)?.name ?? 'Former member'),
  });
  const groupLabel = TASK_GROUPINGS.find((grouping) => grouping.value === groupBy)?.label ?? '';
  const sortLabel = TASK_SORTS.find((sort) => sort.value === sortBy)?.label ?? '';

  const groups = useMemo((): AnyFilterGroup[] => {
    const several = (key: string, label: string, values: string[], options: FilterOption[]): AnyFilterGroup => ({ kind: 'multiple', key, label, values, options });
    const tags = projectTaskFilterRules.tagChoices(tasks, filter);
    const group = (key: string, label: string, value: string, options: { value: string; label: string }[]): FilterGroup => ({ key, label, value: value || ANY, defaultValue: ANY, options: [{ value: ANY, label: 'Any' }, ...options] });
    return [
      group('state', 'Show', filter.state, [{ value: 'open', label: 'Open' }, { value: 'finished', label: 'Finished' }]),
      several('people', 'People', filter.people, [
        ...[...source.members].sort((first, second) => Number(second.id === source.currentUserId) - Number(first.id === source.currentUserId) || first.name.localeCompare(second.name))
          .map((member) => ({ value: member.id, label: member.id === source.currentUserId ? 'Me' : member.name })),
        ...(source.invited ?? []).map((person) => ({ value: person.id, label: `${person.name} (invited)` })),
        { value: 'unassigned', label: 'Unassigned' },
      ]),
      several('statusIds', 'Status', filter.statusIds, source.workflow.map((status) => ({ value: status.id, label: status.name }))),
      group('due', 'Due date', filter.due, DUE_CHOICES.map((choice) => ({ ...choice }))),
      several('priorities', 'Priority', filter.priorities, PRIORITIES.map((priority) => ({ value: priority, label: PRIORITY_NAMES[priority] }))),
      ...(milestones.length > 0 ? [several('milestoneIds', 'Milestone', filter.milestoneIds, [...milestones.map((milestone) => ({ value: milestone.id, label: milestone.name })), { value: 'none', label: 'No milestone' }])] : []),
      ...(tags.length > 0 ? [several('tags', 'Tag', filter.tags, tags.map((tag) => ({ value: tag, label: tag })))] : []),
      group('isWaiting', 'Waiting on other tasks', filter.isWaiting ? 'yes' : '', [{ value: 'yes', label: 'Only these' }]),
    ];
  }, [filter, milestones, source, tasks]);

  const handleApply = (values: FilterValues): void => {
    const valueOf = (key: string): string => { const value = readSingleFilter(values, key); return !value || value === ANY ? '' : value; };
    const read = projectTaskFilterRules.read({
      state: valueOf('state'), due: valueOf('due'), people: readMultiFilter(values, 'people'), statusIds: readMultiFilter(values, 'statusIds'), priorities: readMultiFilter(values, 'priorities'), milestoneIds: readMultiFilter(values, 'milestoneIds'), tags: readMultiFilter(values, 'tags'),
      isWaiting: valueOf('isWaiting') === 'yes', finishedWeek: filter.finishedWeek,
    });
    applyOnceClosed(() => onChangeFilter({ ...read, search: filter.search }));
  };
  const iconButton = { backgroundColor: colors.surface, borderColor: colors.border };
  return (
    <View style={{ backgroundColor: colors.canvas }}>
      <View style={styles.row}>
        <View style={[styles.search, iconButton]}>
          <Search size={18} color={colors.mutedText} />
          <TextInput value={filter.search} onChangeText={(search) => onChangeFilter({ ...filter, search })} placeholder="Search tasks" placeholderTextColor={colors.mutedText} accessibilityLabel="Search tasks" returnKeyType="search" autoCorrect={false} style={[styles.input, { color: colors.text }]} />
          {filter.search ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChangeFilter({ ...filter, search: '' })} style={styles.clear}><X size={16} color={colors.icon} /></Pressable> : null}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={picked > 0 ? `Filter, ${picked} on` : 'Filter'} onPress={() => setIsFiltering(true)} android_ripple={PROJECT_RIPPLE} style={[styles.button, iconButton]}>
          <ListFilter size={18} color={colors.icon} />
          {picked > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{picked}</Text></View> : null}
        </Pressable>
        {onChangeGroupBy ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Grouped by ${groupLabel.toLowerCase()}. Change`} onPress={() => setIsGrouping(true)} android_ripple={PROJECT_RIPPLE} style={[styles.button, iconButton]}>
            <Layers size={18} color={colors.icon} />
          </Pressable>
        ) : null}
        {onChangeSortBy ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Sorted by ${sortLabel.toLowerCase()}. Change`} onPress={() => setIsSorting(true)} android_ripple={PROJECT_RIPPLE} style={[styles.button, iconButton]}>
            <ArrowDownUp size={18} color={sortBy === 'default' ? colors.icon : colors.accentText} />
          </Pressable>
        ) : null}
      </View>
      {chips.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
          {chips.map((chip) => (
            <Pressable key={chip.id} accessibilityRole="button" accessibilityLabel={`Remove filter: ${chip.label}`} onPress={() => onChangeFilter(projectTaskFilterRules.without(filter, chip))} hitSlop={4} android_ripple={PROJECT_RIPPLE} style={[styles.chip, { backgroundColor: colors.control }]}>
              <Text numberOfLines={1} style={{ maxWidth: 200, color: colors.text, fontSize: 13, fontWeight: '600' }}>{chip.label}</Text>
              <X size={14} color={colors.icon} />
            </Pressable>
          ))}
          {chips.length > 1 ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear all filters" onPress={() => onChangeFilter({ ...EMPTY_TASK_FILTER, search: filter.search })} hitSlop={4} style={styles.chip}>
              <Text style={{ color: colors.accentText, fontSize: 13, fontWeight: '700' }}>Clear all</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : null}
      <FilterSheet visible={isFiltering} title="Filter tasks" applyLabel="Show tasks" groups={groups} onApply={handleApply} onClose={() => setIsFiltering(false)} />
      {onChangeGroupBy ? (
        <PickerSheet visible={isGrouping} title="Group by" onClose={() => setIsGrouping(false)}>
          <ScrollView>
            {TASK_GROUPINGS.map((grouping) => <PickerRow key={grouping.value} label={grouping.label} isSelected={grouping.value === groupBy} onPress={() => { setIsGrouping(false); applyOnceClosed(() => onChangeGroupBy(grouping.value)); }} />)}
          </ScrollView>
        </PickerSheet>
      ) : null}
      {onChangeSortBy ? (
        <PickerSheet visible={isSorting} title="Sort by" onClose={() => setIsSorting(false)}>
          <ScrollView>
            {TASK_SORTS.map((sort) => <PickerRow key={sort.value} label={sort.label} detail={sort.detail} isSelected={sort.value === sortBy} onPress={() => { setIsSorting(false); applyOnceClosed(() => onChangeSortBy(sort.value)); }} />)}
          </ScrollView>
        </PickerSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PROJECT_GUTTER, paddingVertical: 8 },
  search: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, borderRadius: 12, borderWidth: 1 },
  input: { flex: 1, minWidth: 0, minHeight: 42, paddingVertical: 0, fontSize: 15 },
  clear: { width: 44, height: 42, alignItems: 'center', justifyContent: 'center' },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1 },
  badge: { position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: PROJECT_ACTION_GREEN },
  badgeText: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
  chips: { gap: 8, paddingHorizontal: PROJECT_GUTTER, paddingBottom: 8 },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 999, overflow: 'hidden' },
});
