import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowUpDown, ListChecks, Search, X } from 'lucide-react-native';
import { ProjectButton, ProjectIconButton, PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectTaskSearch } from '@/lib/hooks/useProjectTaskSearch';

type ProjectSearchProps = { value: string; projectIds: string[]; onChange: (value: string) => void; onSort: () => void; /** What is chosen, when it is not the usual. */ sortLabel: string };

/** One search box: the project list narrows while typing, and "Search tasks" looks inside every project. */
export default function ProjectSearch({ value, projectIds, onChange, onSort, sortLabel }: ProjectSearchProps) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const search = useProjectTaskSearch(projectIds);
  const term = value.trim();
  const handleChange = (text: string): void => { onChange(text); search.setQuery(text); };
  return (
    <View>
      <View style={styles.line}>
      <View style={[styles.box, { backgroundColor: colors.input, borderColor: colors.border }]}>
        <Search size={18} color={colors.mutedText} />
        <TextInput value={value} onChangeText={handleChange} onSubmitEditing={search.handleSearch} maxLength={120} returnKeyType="search" placeholder="Search projects and tasks" placeholderTextColor={colors.mutedText} accessibilityLabel="Search projects and tasks" style={[styles.input, { color: colors.text }]} />
        {value ? <ProjectIconButton size={44} accessibilityLabel="Clear search" onPress={() => handleChange('')}><X size={18} color={colors.mutedText} /></ProjectIconButton> : null}
      </View>
      <ProjectIconButton size={44} accessibilityLabel={sortLabel ? `Filter and sort: ${sortLabel}` : 'Filter and sort'} onPress={onSort}><ArrowUpDown size={20} color={sortLabel ? colors.accentText : colors.icon} /></ProjectIconButton>
      </View>
      {term.length >= 2 && !search.searched ? (
        <Pressable accessibilityRole="button" accessibilityState={{ busy: search.working, disabled: search.working }} disabled={search.working} onPress={search.handleSearch} android_ripple={PROJECT_RIPPLE} style={styles.row}>
          <ListChecks size={18} color={colors.accentText} />
          <Text numberOfLines={1} style={{ flex: 1, color: colors.accentText, fontSize: 15, fontWeight: '700' }}>{search.working ? 'Searching tasks…' : `Search tasks for "${term}"`}</Text>
        </Pressable>
      ) : null}
      {search.error ? <Text accessibilityRole="alert" style={[styles.note, { color: colors.destructiveText }]}>{search.error}</Text> : null}
      {search.searched ? (
        <View>
          <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.mutedText }]}>{search.items.length === 0 ? 'No tasks match.' : `${search.items.length}${search.hasMore ? '+' : ''} ${search.items.length === 1 ? 'task' : 'tasks'}`}</Text>
          {search.items.map((item) => (
            <Pressable key={`${item.projectId}:${item.taskId}`} accessibilityRole="button" accessibilityLabel={`${item.title}, ${item.projectName}`} accessibilityHint="Opens the task" onPress={() => router.push({ pathname: '/projectManagement/[id]', params: { id: item.projectId, task: item.taskId } })} android_ripple={PROJECT_RIPPLE} style={styles.result}>
              <Text numberOfLines={2} style={{ color: colors.text, fontSize: 15, lineHeight: 20, fontWeight: '600' }}>{item.title}</Text>
              <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>{item.projectName}</Text>
            </Pressable>
          ))}
          {search.hasMore ? <ProjectButton label="Show more tasks" variant="secondary" isCompact isBusy={search.working} onPress={search.loadMore} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: -8 },
  box: { flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, borderRadius: 12, borderWidth: 1 },
  input: { flex: 1, minHeight: 48, fontSize: 16 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  result: { minHeight: 48, justifyContent: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8 },
  note: { paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, lineHeight: 18 },
});
