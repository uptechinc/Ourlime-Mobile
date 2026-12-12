import { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ChevronDown, ChevronUp, Users } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import UserAvatar from '@/components/ui/UserAvatar';
import { EmptyPanel, PanelHeader } from '@/components/projectManagement/ProjectPanelParts';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import ProjectResourceSchedule from '@/components/projectManagement/ProjectResourceSchedule';
import ProjectMaterialsPanel from '@/components/projectManagement/ProjectMaterialsPanel';
import { useProjectAvailability } from '@/lib/hooks/useProjectAvailability';
import { useProjectAllocation } from '@/lib/hooks/useProjectAllocation';
import ProjectAllocationConsentCard from '@/components/projectManagement/ProjectAllocationConsentCard';
import { estimatedHoursDue, groupProjectWorkByMember, projectAvailabilityWindow, projectCapacityPercent } from '@/lib/services/ProjectAvailabilityRules';
import { STATUS_LABELS, formatDuration, priorityColor, taskMinutes } from '@/components/projectManagement/projectFormat';
import type { Task, TeamMember } from '@/lib/types/project';

type ProjectWorkloadPanelProps = {
  projectId: string;
  currentUserId: string;
  active: boolean;
  tasks: Task[];
  matchingTasks?: Task[];
  teamMembers: TeamMember[];
  onSelectTask: (task: Task) => void;
};

export default function ProjectWorkloadPanel({ projectId, currentUserId, active, tasks, matchingTasks, teamMembers, onSelectTask }: ProjectWorkloadPanelProps) {
  const { colors } = useAppTheme();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const form = useProjectAvailability(projectId, currentUserId);
  const crossProject = form.availability?.features?.crossProjectAvailability === true;
  const allocation = useProjectAllocation(projectId, crossProject);
  const { start, end } = projectAvailabilityWindow();

  const workloads = useMemo(() => {
    const grouped = groupProjectWorkByMember(teamMembers.map((member) => member.id), tasks.filter((task) => !task.archived));
    return teamMembers.map((member) => {
      const assigned = grouped.get(member.id) ?? [];
      return {
        member,
        assigned,
        dueHours: estimatedHoursDue(assigned, { start, end }),
        loggedMinutes: assigned.reduce((sum, task) => sum + taskMinutes(task), 0),
        done: assigned.filter((task) => task.status === 'done').length,
        active: assigned.filter((task) => task.status === 'in-progress' || task.status === 'blocked').length,
      };
    });
  }, [tasks, teamMembers, start, end]);
  const matchingIds = useMemo(() => matchingTasks ? new Set(matchingTasks.map((task) => task.id)) : null, [matchingTasks]);

  return (
    <View style={{ gap: 12 }}>
      <PanelHeader
        icon={<Users size={18} color={colors.accent} />}
        title="Team workload"
        description="Compare open task estimates due in the next seven days with the weekly hours teammates choose to share."
      />
      {form.busy && !form.availability ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading weekly availability…</Text> : null}
      {form.error ? <View style={{ gap: 8 }}>
        <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{form.error}</Text>
        <ProjectButton label="Reload availability" variant="secondary" isDisabled={form.busy} onPress={() => void form.reload()} />
      </View> : null}
      {active && form.availability?.canEdit ? <View style={{ gap: 8, backgroundColor: colors.surface, borderRadius: 16, borderColor: colors.border, borderWidth: 1, padding: 14 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>My weekly availability in hours</Text>
        <TextInput accessibilityLabel="My weekly availability in hours" keyboardType="number-pad" maxLength={3}
          style={{ color: colors.text, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 46, paddingHorizontal: 12 }}
          value={form.hours} editable={!form.busy} onChangeText={form.setHours} />
        <Text style={{ color: colors.secondaryText }}>Accepted project members can see your estimate. Clear the field to remove it.</Text>
        <ProjectButton label="Save availability" isDisabled={form.busy} onPress={form.save} />
      </View> : typeof form.availability?.weeklyHours[currentUserId] === 'number' ? (
        <ProjectButton variant="secondary" label="Remove my availability" isDisabled={form.busy} onPress={form.clear} />
      ) : null}
      {form.saved ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>Availability saved.</Text> : null}
      {crossProject ? <ProjectAllocationConsentCard allocation={allocation} active={active} /> : null}
      <ProjectResourceSchedule projectId={projectId} />
      <ProjectMaterialsPanel projectId={projectId} />
      {workloads.length === 0 ? (
        <EmptyPanel icon={<Users size={26} color={colors.mutedText} />} title="No team members" message="No team members found in this project." />
      ) : (
        <View style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          {workloads.map((workload, index) => {
            const expanded = expandedId === workload.member.id;
            const visibleTasks = expanded && matchingIds ? workload.assigned.filter((task) => matchingIds.has(task.id)) : workload.assigned;
            const capacity = form.availability?.weeklyHours[workload.member.id];
            const overloaded = typeof capacity === 'number' && workload.dueHours > capacity;
            const elsewhere = allocation.view?.committedElsewhere[workload.member.id];
            return (
              <View key={workload.member.id} style={{ padding: 14, gap: 10, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.border }}>
                <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded }} activeOpacity={0.75} onPress={() => setExpandedId(expanded ? null : workload.member.id)} style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <UserAvatar userId={workload.member.id} profileImage={workload.member.avatar} firstName={workload.member.name} size={38} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 14, fontWeight: '800', flexShrink: 1 }}>{workload.member.name}</Text>
                        <Text style={{ color: colors.mutedText, fontSize: 10, fontWeight: '700', textTransform: 'capitalize', backgroundColor: colors.control, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, overflow: 'hidden' }}>{workload.member.role}</Text>
                      </View>
                      <Text style={{ color: colors.mutedText, fontSize: 12 }}>{workload.assigned.length} task{workload.assigned.length !== 1 ? 's' : ''} ({workload.active} active, {workload.done} done)</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ color: colors.mutedText, fontSize: 9, fontWeight: '800' }}>LOGGED TIME</Text>
                      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>{formatDuration(workload.loggedMinutes)}</Text>
                    </View>
                    {expanded ? <ChevronUp size={16} color={colors.mutedText} /> : <ChevronDown size={16} color={colors.mutedText} />}
                  </View>
                  <View style={{ gap: 4 }}>
                    <Text style={{ color: overloaded ? colors.destructiveText : colors.secondaryText, fontSize: 12 }}>
                      {workload.dueHours.toLocaleString(undefined, { maximumFractionDigits: 2 })}h due in the next 7 days · {typeof capacity === 'number' ? `${capacity}h available` : 'Availability unset'}
                      {overloaded ? ' · Over capacity' : ''}
                    </Text>
                    {typeof elsewhere === 'number' ? (
                      <Text style={{ color: colors.secondaryText, fontSize: 12 }}>{elsewhere}h/week shared in their other projects (with their consent)</Text>
                    ) : null}
                    {typeof capacity === 'number' ? <View style={{ height: 7, borderRadius: 999, backgroundColor: colors.control, overflow: 'hidden' }}>
                      <View style={{ height: '100%', width: `${projectCapacityPercent(workload.dueHours, capacity)}%`, backgroundColor: overloaded ? colors.destructiveText : colors.accent }} />
                    </View> : null}
                  </View>
                </TouchableOpacity>
                {expanded ? (
                  visibleTasks.length === 0 ? (
                    <Text style={{ color: colors.mutedText, fontSize: 12 }}>{matchingIds ? 'No assigned tasks match the filters.' : 'No tasks currently assigned to this member.'}</Text>
                  ) : (
                    <View style={{ gap: 6 }}>
                      {visibleTasks.map((task) => (
                        <TouchableOpacity key={task.id} onPress={() => onSelectTask(task)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 10, backgroundColor: colors.control }}>
                          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: priorityColor(task.priority) }} />
                          <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 12, fontWeight: '700' }}>{task.title}</Text>
                          <Text style={{ color: colors.mutedText, fontSize: 11 }}>{task.estimatedTime || 0}h · {STATUS_LABELS[task.status]}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}
