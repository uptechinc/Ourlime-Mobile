import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { CloudOff, FolderKanban, Search, X } from 'lucide-react-native';
import MySharedHoursSheet from '@/components/projectManagement/MySharedHoursSheet';
import ProjectCard from '@/components/projectManagement/ProjectCard';
import ProjectReviewAccessSection from '@/components/projectManagement/ProjectReviewAccessSection';
import { ProjectCardSkeleton } from '@/components/projectManagement/ProjectSkeletons';
import { PROJECT_RIPPLE, ProjectChip, ProjectEmptyState } from '@/components/projectManagement/ProjectUiParts';
import ProjectInvitations from '@/components/projectManagement/work/home/ProjectInvitations';
import ProjectSearch from '@/components/projectManagement/work/home/ProjectSearch';
import FilterSheet, { readSingleFilter, type FilterValues } from '@/components/ui/FilterSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { summarizeProjectPortfolio } from '@/lib/helpers/projectPortfolioSummary';
import type { ProjectDirectoryActions } from '@/lib/hooks/useProjectDirectoryActions';
import { useProjectPulses } from '@/lib/hooks/useProjectPulses';
import { DEFAULT_PROJECT_FILTERS, PROJECT_ROLE_FILTERS, PROJECT_SORTS, PROJECT_STATUS_FILTERS, projectDirectoryRules, type ProjectDirectoryFilters } from '@/lib/services/ProjectDirectoryRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import type { ProjectRecord } from '@/lib/types/project';
import CopyrightFooter from '@/components/ui/CopyrightFooter';

type ProjectsTabProps = {
  projects: ProjectRecord[];
  invitations: ProjectRecord[];
  currentUserId: string;
  /** The project a notice was about. */
  focusedId: string;
  isLoading: boolean;
  error: string;
  /** Why projects cannot be changed right now; '' when they can. */
  blockedReason: string;
  openingProjectId: string | null;
  isDisabled: boolean;
  bottomInset: number;
  actions: ProjectDirectoryActions;
  onOpen: (projectId: string) => void;
};

const CARD_WIDTHS = ['62%', '48%', '56%'] as const;

/** Every project this person is in, with invitations on top. */
export default function ProjectsTab({ projects, invitations, currentUserId, focusedId, isLoading, error, blockedReason, openingProjectId, isDisabled, bottomInset, actions, onOpen }: ProjectsTabProps) {
  const { colors } = useAppTheme();
  const [filters, setFilters] = useState<ProjectDirectoryFilters>(DEFAULT_PROJECT_FILTERS);
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Raised on pull to refresh so review invitations are read again too.
  const [refreshKey, setRefreshKey] = useState(0);
  const { pulses, isLoaded: isPulseLoaded, reload } = useProjectPulses(projects, currentUserId);
  const overdue = useMemo(() => projectDirectoryRules.overdue(projects, pulses), [projects, pulses]);
  const canFilterOverdue = isPulseLoaded && overdue.count > 0;
  const isOverdueOnly = onlyOverdue && canFilterOverdue;
  const visible = useMemo(() => projectDirectoryRules.list(projects, filters, focusedId).filter((project) => !isOverdueOnly || (pulses.get(project.id)?.overdueTasks ?? 0) > 0), [filters, focusedId, isOverdueOnly, projects, pulses]);
  const overdueLabel = `${overdue.count}${overdue.isPartial ? '+' : ''} overdue ${overdue.count === 1 && !overdue.isPartial ? 'task' : 'tasks'}`;
  const projectIds = useMemo(() => projects.map((project) => project.id), [projects]);
  const portfolio = useMemo(() => summarizeProjectPortfolio(projects), [projects]);
  const isEmpty = projects.length === 0;
  const change = (patch: Partial<ProjectDirectoryFilters>): void => setFilters((current) => ({ ...current, ...patch }));
  const sortLabel = filters.sort === DEFAULT_PROJECT_FILTERS.sort ? '' : PROJECT_SORTS.find((sort) => sort.value === filters.sort)?.label ?? '';
  const roleLabel = filters.role === 'all' ? '' : PROJECT_ROLE_FILTERS.find((role) => role.value === filters.role)?.label ?? '';
  const statusCounts = PROJECT_STATUS_FILTERS.map((filter) => ({ ...filter, count: projects.filter((project) => projectDirectoryRules.matchesStatus(project, filter.value)).length }));
  const statuses = statusCounts.filter((filter) => filter.count > 0 || filter.value === 'open' || filter.value === filters.status);
  // Open and All say the same while nothing is finished.
  const hasStatuses = statuses.some((filter) => filter.value !== 'open' && filter.value !== 'all');
  const filterLabel = [roleLabel, sortLabel].filter(Boolean).join(' · ');

  const handleRefresh = async (): Promise<void> => {
    setIsRefreshing(true);
    setRefreshKey((value) => value + 1);
    await actions.refresh();
    void reload();
    setIsRefreshing(false);
  };
  const handleApply = (values: FilterValues): void => {
    const role = PROJECT_ROLE_FILTERS.find((entry) => entry.value === readSingleFilter(values, 'role'))?.value;
    const sort = PROJECT_SORTS.find((entry) => entry.value === readSingleFilter(values, 'sort'))?.value;
    change({ ...(role ? { role } : {}), ...(sort ? { sort } : {}) });
  };

  const header = (
    <View style={styles.header}>
      {error && !isEmpty ? <View style={styles.notice}><CloudOff size={16} color={colors.mutedText} /><Text accessibilityRole="alert" style={[styles.noticeText, { color: colors.mutedText }]}>Showing saved projects. {error}</Text></View> : null}
      {blockedReason && !isLoading ? <Text style={[styles.noticeText, { color: colors.mutedText }]}>{blockedReason}</Text> : null}
      <ProjectInvitations invitations={invitations} workingProjectId={actions.workingProjectId} isDisabled={Boolean(blockedReason)} onAccept={(project) => void actions.respond(project, 'accept')} onDecline={(project) => actions.openSheet({ kind: 'decline', project })} />
      {isLoading ? null : <ProjectReviewAccessSection refreshKey={refreshKey} canRespond={!blockedReason} />}
      {isEmpty ? null : <>
        <ProjectSearch value={filters.search} projectIds={projectIds} onChange={(search) => change({ search })} onSort={() => setIsFilterOpen(true)} sortLabel={filterLabel} />
        {hasStatuses || filterLabel || canFilterOverdue ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.bleed} contentContainerStyle={styles.chips}>
            {filterLabel ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`${filterLabel}. Back to every role, newest activity first`} onPress={() => change({ role: DEFAULT_PROJECT_FILTERS.role, sort: DEFAULT_PROJECT_FILTERS.sort })} hitSlop={4} android_ripple={PROJECT_RIPPLE} style={[styles.filter, { backgroundColor: colors.control }]}>
                <Text numberOfLines={1} style={{ maxWidth: 200, color: colors.text, fontSize: 13, fontWeight: '600' }}>{filterLabel}</Text>
                <X size={14} color={colors.icon} />
              </Pressable>
            ) : null}
            {canFilterOverdue ? <ProjectChip label={overdueLabel} accessibilityLabel={`${overdueLabel}. Show only these projects`} isSelected={isOverdueOnly} onPress={() => setOnlyOverdue(!onlyOverdue)} /> : null}
            {hasStatuses ? statuses.map((filter) => <ProjectChip key={filter.value} label={filter.label} count={filter.count} isSelected={filters.status === filter.value} onPress={() => change({ status: filter.value })} />) : null}
          </ScrollView>
        ) : null}
        {isOverdueOnly && overdue.isPartial ? <Text style={[styles.noticeText, { color: colors.mutedText }]}>Not every task could be checked, so there may be more.</Text> : null}
      </>}
    </View>
  );

  const renderEmpty = () => {
    if (isLoading) return <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading projects" style={styles.skeletons}>{CARD_WIDTHS.map((width) => <ProjectCardSkeleton key={width} titleWidth={width} />)}</View>;
    if (isEmpty && error) return <ProjectEmptyState icon={<CloudOff size={32} color={colors.mutedText} />} title="Projects could not be loaded" hint={error} secondaryLabel="Try again" onSecondary={() => void actions.refresh()} />;
    if (isEmpty) return <ProjectEmptyState icon={<FolderKanban size={32} color={colors.mutedText} />} title="No projects yet" hint="Start from a template, such as a class project or an event, or from a blank one. Only people you invite can see it." actionLabel={blockedReason ? undefined : 'Start a project'} onAction={() => actions.openSheet({ kind: 'create' })} />;
    const isFiltered = projectDirectoryRules.isFiltered(filters) || isOverdueOnly;
    return <ProjectEmptyState icon={<Search size={32} color={colors.mutedText} />} title={filters.search.trim() ? 'No projects match' : 'No projects here'} hint={isFiltered ? undefined : 'Past projects are under the other filters.'} secondaryLabel="Show all projects" onSecondary={() => { setOnlyOverdue(false); change({ search: '', status: 'all', role: 'all' }); }} />;
  };

  return (
    <View style={styles.screen}>
      <FlashList
        data={visible}
        extraData={[pulses, openingProjectId, actions.workingProjectId, isDisabled, colors]}
        keyExtractor={(project) => project.id}
        renderItem={({ item: project }) => (
          <View style={styles.card}>
            <ProjectCard
              project={project}
              pulse={pulses.get(project.id)}
              isFocused={project.id === focusedId}
              isOpening={openingProjectId === project.id || actions.workingProjectId === project.id}
              isDisabled={isDisabled}
              onOpen={onOpen}
              onMenu={project.isOwner || projectPermissions.can(project.role, 'project.edit') ? () => actions.openSheet({ kind: 'menu', project }) : undefined}
            />
          </View>
        )}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={isEmpty ? <CopyrightFooter /> : (
          <View style={styles.footer}>
            <Text style={[styles.noticeText, { color: colors.mutedText }]}>{portfolio.openTasks} open and {portfolio.finishedTasks} finished tasks in your current projects</Text>
            <MySharedHoursSheet />
            <CopyrightFooter />
          </View>
        )}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} tintColor={colors.accent} />}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 + bottomInset }}
      />
      <FilterSheet
        visible={isFilterOpen}
        title="Filter and sort"
        groups={[
          { key: 'role', label: 'My role', options: PROJECT_ROLE_FILTERS, value: filters.role, defaultValue: DEFAULT_PROJECT_FILTERS.role },
          { key: 'sort', label: 'Sort by', options: PROJECT_SORTS, value: filters.sort, defaultValue: DEFAULT_PROJECT_FILTERS.sort },
        ]}
        applyLabel="Apply"
        onApply={handleApply}
        onClose={() => setIsFilterOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: 12, paddingTop: 4, paddingBottom: 12 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  noticeText: { flexShrink: 1, fontSize: 13, lineHeight: 18 },
  bleed: { marginHorizontal: -16 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 4 },
  filter: { minHeight: 36, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 999, overflow: 'hidden' },
  card: { paddingBottom: 12 },
  skeletons: { gap: 12 },
  footer: { gap: 12, paddingTop: 12 },
});
