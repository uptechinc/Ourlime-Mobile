import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PROJECT_RIPPLE, ProjectButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import ProjectRangeBar from '@/components/projectManagement/work/views/ProjectRangeBar';
import { toCalendarString } from '@/components/projectManagement/projectFormat';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { buildProjectAgenda, formatProjectAgendaDay, groupProjectAgenda, moveProjectAgendaDate, PROJECT_AGENDA_PAGE_SIZE, PROJECT_AGENDA_WEEK_DAYS } from '@/lib/services/ProjectAgendaRules';
import type { Milestone, ProjectDeliverable, Task } from '@/lib/types/project';

type ProjectAgendaPanelProps = {
  tasks: Task[];
  milestones: Milestone[];
  deliverables: ProjectDeliverable[];
  onSelectTask: (task: Task) => void;
};

export default function ProjectAgendaPanel({ tasks, milestones, deliverables, onSelectTask }: ProjectAgendaPanelProps) {
  const { colors } = useAppTheme();
  const [start, setStart] = useState(() => new Date());
  const [limit, setLimit] = useState(PROJECT_AGENDA_PAGE_SIZE);
  const entries = useMemo(() => buildProjectAgenda(start, tasks, milestones, deliverables), [start, tasks, milestones, deliverables]);
  const visible = entries.slice(0, limit);
  const end = moveProjectAgendaDate(start, PROJECT_AGENDA_WEEK_DAYS - 1);

  const handleStartChange = (date: Date) => {
    setStart(date);
    setLimit(PROJECT_AGENDA_PAGE_SIZE);
  };

  return (
    <View style={{ gap: 12 }}>
      <ProjectRangeBar label={`${projectInsightRules.shortDate(toCalendarString(start))} to ${projectInsightRules.shortDate(toCalendarString(end))}`} onBack={() => handleStartChange(moveProjectAgendaDate(start, -PROJECT_AGENDA_WEEK_DAYS))} onToday={() => handleStartChange(new Date())} onNext={() => handleStartChange(moveProjectAgendaDate(start, PROJECT_AGENDA_WEEK_DAYS))} />
      {entries.length === 0 ? <Text style={{ color: colors.mutedText, fontSize: 14 }}>Nothing is planned for this week.</Text> : null}
      {visible.length > 0 ? (
        <ProjectSection>
          {Array.from(groupProjectAgenda(visible), ([date, items]) => (
            <View key={date}>
              <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 14 }}>{formatProjectAgendaDay(date)}</Text>
              {items.map((entry) => {
                const { task } = entry;
                const detail = `${entry.label}${entry.complete ? ' · Complete' : ''}`;
                const content = <><Text style={{ color: colors.text, fontWeight: '700' }}>{entry.title}</Text><Text style={{ color: colors.secondaryText, fontSize: 12 }}>{detail}</Text></>;
                const rowStyle = { minHeight: 48, paddingVertical: 8, justifyContent: 'center' as const };
                return task
                  ? <Pressable key={entry.key} accessibilityRole="button" accessibilityLabel={`${entry.title}. ${detail}`} onPress={() => onSelectTask(task)} android_ripple={PROJECT_RIPPLE} style={rowStyle}>{content}</Pressable>
                  : <View key={entry.key} style={rowStyle}>{content}</View>;
              })}
            </View>
          ))}
        </ProjectSection>
      ) : null}
      {visible.length < entries.length ? <ProjectButton label="Show more agenda entries" variant="secondary" onPress={() => setLimit((value) => value + PROJECT_AGENDA_PAGE_SIZE)} /> : null}
    </View>
  );
}
