import { Text, TextInput, View } from 'react-native';
import ProjectAllocationConsentCard from '@/components/projectManagement/ProjectAllocationConsentCard';
import ProjectMaterialsPanel from '@/components/projectManagement/ProjectMaterialsPanel';
import ProjectResourceSchedule from '@/components/projectManagement/ProjectResourceSchedule';
import { ProjectButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import WorkloadGrid from '@/components/projectManagement/work/insights/WorkloadGrid';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectAllocation } from '@/lib/hooks/useProjectAllocation';
import { useProjectAvailability } from '@/lib/hooks/useProjectAvailability';
import type { Task, TeamMember } from '@/lib/types/project';

type ProjectWorkloadPanelProps = {
  projectId: string;
  currentUserId: string;
  /** The project's status allows changes. */
  active: boolean;
  tasks: Task[];
  /** Accepted members. */
  teamMembers: TeamMember[];
  /** Invited people as well. */
  people: TeamMember[];
  onSelectTask: (task: Task) => void;
};
const NO_HOURS: { [userId: string]: number } = {};

/** Who has how much to do on each day, then the hours people share and the project's equipment and materials. */
export default function ProjectWorkloadPanel({ projectId, currentUserId, active, tasks, teamMembers, people, onSelectTask }: ProjectWorkloadPanelProps) {
  const { colors } = useAppTheme();
  const form = useProjectAvailability(projectId, currentUserId);
  const crossProject = form.availability?.features?.crossProjectAvailability === true;
  const allocation = useProjectAllocation(projectId, crossProject);
  const canEditHours = active && form.availability?.canEdit === true;
  const hasOwnHours = typeof form.availability?.weeklyHours[currentUserId] === 'number';
  return (
    <View style={{ gap: 16 }}>
      <WorkloadGrid tasks={tasks} members={teamMembers} people={people} currentUserId={currentUserId} weeklyHours={form.availability?.weeklyHours ?? NO_HOURS} committedElsewhere={allocation.view?.committedElsewhere} onSelectTask={onSelectTask} />
      {form.error ? <View style={{ gap: 8 }}>
        <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 14 }}>{form.error}</Text>
        <ProjectButton label="Load shared hours again" variant="secondary" isCompact isDisabled={form.busy} onPress={() => void form.reload()} />
      </View> : null}
      {canEditHours || hasOwnHours ? (
        <ProjectSection title="My hours a week">
          {canEditHours ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TextInput accessibilityLabel="My hours a week for this project" keyboardType="number-pad" maxLength={3} placeholder="40" placeholderTextColor={colors.mutedText} value={form.hours} editable={!form.busy} onChangeText={form.setHours}
              style={{ flex: 1, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 }} />
            <ProjectButton label="Save" accessibilityLabel="Save my hours" isDisabled={form.busy} onPress={form.save} />
          </View> : <ProjectButton variant="secondary" isCompact label="Remove my hours" isDisabled={form.busy} onPress={form.clear} />}
          <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>{form.saved ? 'Saved.' : 'Everyone in the project can see this. Without it, 40 hours are counted.'}</Text>
        </ProjectSection>
      ) : null}
      {crossProject ? <ProjectAllocationConsentCard allocation={allocation} active={active} /> : null}
      <ProjectResourceSchedule projectId={projectId} />
      <ProjectMaterialsPanel projectId={projectId} />
    </View>
  );
}
