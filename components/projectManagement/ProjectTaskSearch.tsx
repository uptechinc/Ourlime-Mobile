import { Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { useProjectTaskSearch } from '@/lib/hooks/useProjectTaskSearch';

type ProjectTaskSearchProps = { projectIds: string[] };
export default function ProjectTaskSearch({ projectIds }: ProjectTaskSearchProps) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const search = useProjectTaskSearch(projectIds);
  return <View style={{ gap: 8, padding: 14, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface }}>
    <Text accessibilityRole="header" style={{ fontWeight: '800', color: colors.text }}>Search tasks across projects</Text>
    <TextInput accessibilityLabel="Search tasks across projects" placeholder="Task title, description or tag" placeholderTextColor={colors.mutedText}
      value={search.query} onChangeText={search.setQuery} editable={!search.working} maxLength={120} returnKeyType="search" onSubmitEditing={search.handleSearch}
      style={{ minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12, color: colors.text }} />
    <ProjectButton label="Search tasks" onPress={search.handleSearch} isDisabled={search.working || search.query.trim().length < 2} />
    {search.limited ? <Text style={{ color: colors.mutedText }}>Search covers the first 250 projects in your directory.</Text> : null}
    {search.working || search.searched ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedText }}>{search.working ? 'Searching tasks…' : `${search.items.length} matches found${search.hasMore ? ' so far' : ''}.`}</Text> : null}
    {search.error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{search.error}</Text> : null}
    {search.items.map((item) => <Pressable key={`${item.projectId}:${item.taskId}`} accessibilityRole="link"
      onPress={() => router.push({ pathname: '/projectManagement/[id]', params: { id: item.projectId, task: item.taskId } })}
      style={{ minHeight: 48, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}>
      <Text style={{ color: colors.accentText, fontWeight: '700' }}>{item.title}</Text>
      <Text style={{ color: colors.mutedText }}>{item.projectName}</Text>
    </Pressable>)}
    {search.hasMore ? <ProjectButton label="Search more tasks" variant="secondary" isDisabled={search.working} onPress={search.loadMore} /> : null}
  </View>;
}
