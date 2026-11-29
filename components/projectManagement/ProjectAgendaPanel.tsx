import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CalendarDays } from 'lucide-react-native';
import { PanelHeader } from '@/components/projectManagement/ProjectPanelParts';
import { PROJECT_RIPPLE, ProjectButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import DateTimeField from '@/components/ui/DateTimeField';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { buildProjectAgenda, formatProjectAgendaDate, formatProjectAgendaDay, groupProjectAgenda, moveProjectAgendaDate, PROJECT_AGENDA_PAGE_SIZE, PROJECT_AGENDA_WEEK_DAYS } from '@/lib/services/ProjectAgendaRules';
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
      <PanelHeader icon={<CalendarDays size={18} color={colors.accent} />} title="Weekly agenda"
        description="Task starts and deadlines, milestones, and deliverables for seven days." />
      <DateTimeField label="Week starts on" mode="date" value={start} placeholder="Choose agenda date" onChange={handleStartChange} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ProjectButton label="Previous" accessibilityLabel="Previous agenda week" variant="secondary" onPress={() => handleStartChange(moveProjectAgendaDate(start, -PROJECT_AGENDA_WEEK_DAYS))} />
        <ProjectButton label="Today" variant="secondary" onPress={() => handleStartChange(new Date())} />
        <ProjectButton label="Next" accessibilityLabel="Next agenda week" variant="secondary" onPress={() => handleStartChange(moveProjectAgendaDate(start, PROJECT_AGENDA_WEEK_DAYS))} />
      </View>
      <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText, fontWeight: '600' }}>
        {formatProjectAgendaDate(start)} to {formatProjectAgendaDate(end)}. {entries.length === 0 ? 'Nothing scheduled.' : `${visible.length} of ${entries.length} entries.`}
      </Text>
      {visible.length > 0 ? (
        <ProjectSection>
          {Array.from(groupProjectAgenda(visible), ([date, items]) => (
            <View key={date}>
              <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', marginTop: 10, marginBottom: 3 }}>{formatProjectAgendaDay(date)}</Text>
              {items.map((entry) => {
                const { task } = entry;
                const detail = `${entry.label}${entry.complete ? ' · Complete' : ''}`;
                const content = <><Text style={{ color: colors.text, fontWeight: '700' }}>{entry.title}</Text><Text style={{ color: colors.secondaryText, fontSize: 12 }}>{detail}</Text></>;
                const rowStyle = { minHeight: 44, paddingHorizontal: 8, paddingVertical: 8, justifyContent: 'center' as const };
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
