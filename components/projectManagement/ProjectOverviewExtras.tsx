import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { CalendarClock, Link2, Users } from 'lucide-react-native';
import ProjectCommunityLinkCard from '@/components/projectManagement/ProjectCommunityLinkCard';
import ProjectLinksPanel from '@/components/projectManagement/ProjectLinksPanel';
import ProjectMeetingsPanel from '@/components/projectManagement/ProjectMeetingsPanel';
import { ProjectSection, ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectRecord, Task, TeamMember } from '@/lib/types/project';

type ProjectOverviewExtrasProps = {
  project: ProjectRecord;
  tasks: Task[];
  members: TeamMember[];
  currentUserId: string;
  canManage: boolean;
  canLink: boolean;
  onOpenTask: (taskId: string) => boolean;
};
type ExtraId = 'community' | 'links' | 'meetings';
/** Counts the taps on an "Add" row; each one opens that card's form. */
type Starts = { [extra in ExtraId]: number };

/** Community, events and jobs, and meetings. Each shows as a card once it holds something; until then it is one row under "Add to this project". */
export default function ProjectOverviewExtras({ project, tasks, members, currentUserId, canManage, canLink, onOpenTask }: ProjectOverviewExtrasProps) {
  const { colors } = useAppTheme();
  const [starts, setStarts] = useState<Starts>({ community: 0, links: 0, meetings: 0 });
  const [canAdd, setCanAdd] = useState<{ [extra in ExtraId]: boolean }>({ community: false, links: false, meetings: false });
  const report = useCallback((extra: ExtraId, value: boolean): void => setCanAdd((current) => (current[extra] === value ? current : { ...current, [extra]: value })), []);
  const handleCommunity = useCallback((value: boolean): void => report('community', value), [report]);
  const handleLinks = useCallback((value: boolean): void => report('links', value), [report]);
  const handleMeetings = useCallback((value: boolean): void => report('meetings', value), [report]);
  const handleStart = (extra: ExtraId): void => setStarts((current) => ({ ...current, [extra]: current[extra] + 1 }));
  const icon = { size: 20, color: colors.icon };
  return (
    <>
      <ProjectCommunityLinkCard project={project} canManage={canManage} startCount={starts.community} onCanAddChange={handleCommunity} />
      <ProjectLinksPanel projectId={project.id} tasks={tasks} canManage={canLink} startCount={starts.links} onCanAddChange={handleLinks} />
      {/* Shows nothing while the server has it switched off. */}
      <ProjectMeetingsPanel projectId={project.id} members={members} currentUserId={currentUserId} onOpenTask={onOpenTask} startCount={starts.meetings} onCanAddChange={handleMeetings} />
      {canAdd.community || canAdd.links || canAdd.meetings ? (
        <ProjectSection title="Add to this project" style={{ gap: 4 }}>
          <View style={{ marginHorizontal: -16 }}>
            {canAdd.community ? <ProjectSheetRow label="Community" icon={<Users {...icon} />} onPress={() => handleStart('community')} /> : null}
            {canAdd.links ? <ProjectSheetRow label="Event or job" icon={<Link2 {...icon} />} onPress={() => handleStart('links')} /> : null}
            {canAdd.meetings ? <ProjectSheetRow label="Meeting notes" icon={<CalendarClock {...icon} />} onPress={() => handleStart('meetings')} /> : null}
          </View>
        </ProjectSection>
      ) : null}
    </>
  );
}
