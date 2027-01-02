import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import { useWorkspaceResource } from '@/lib/hooks/useCommunityWorkspace';
import type { CommunityCalendarEntry, CommunityCalendarKind } from '@/lib/types/communityWorkspace';
import { WorkspaceBadge, WorkspaceCard, WorkspaceFilterChips, WorkspaceItem, WorkspaceStatus } from './WorkspaceParts';

type Props = { communityId: string; title: string; onOpenEntry: (entry: CommunityCalendarEntry) => void };

const KIND_LABEL: { [kind in CommunityCalendarKind]: string } = { event: 'Event', notice: 'Deadline', form: 'Form closes' };
const KIND_FILTERS: { value: CommunityCalendarKind; label: string }[] = [{ value: 'event', label: 'Events' }, { value: 'notice', label: 'Notice deadlines' }, { value: 'form', label: 'Form deadlines' }];

/** One month of the Community's events, notice deadlines and form closing dates, as an agenda. */
export default function CommunityCalendarWorkspace({ communityId, title, onOpenEntry }: Props) {
  const { colors } = useAppTheme();
  const [month, setMonth] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1); });
  const [kinds, setKinds] = useState<CommunityCalendarKind[]>(['event', 'notice', 'form']);
  const from = month.toISOString();
  const to = new Date(month.getFullYear(), month.getMonth() + 1, 1).toISOString();
  const calendar = useWorkspaceResource(() => communityWorkspaceService.call({ action: 'calendar', communityId, from, to }), [communityId, from, to]);
  const entries = (calendar.data?.entries ?? []).filter((entry) => kinds.includes(entry.kind));
  const toggleKind = (kind: CommunityCalendarKind) => setKinds((current) => current.includes(kind) ? current.filter((entry) => entry !== kind) : [...current, kind]);
  const days = new Map<string, CommunityCalendarEntry[]>();
  entries.forEach((entry) => {
    const key = new Date(entry.startsAt).toDateString();
    days.set(key, [...(days.get(key) ?? []), entry]);
  });
  const step = (delta: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + delta, 1));

  return (
    <WorkspaceCard title={title} description="Events, deadlines and form closing dates in one place.">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => step(-1)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><ChevronLeft size={22} color={colors.icon} /></Pressable>
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 16 }}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Next month" onPress={() => step(1)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><ChevronRight size={22} color={colors.icon} /></Pressable>
      </View>
      <WorkspaceFilterChips label="Show on the calendar" values={kinds} options={KIND_FILTERS} onToggle={toggleKind} />
      <WorkspaceStatus isLoading={calendar.isLoading} error={calendar.error} onRetry={() => void calendar.reload()}
        empty={!calendar.data || entries.length ? null : !kinds.length ? 'Choose what to show above.' : calendar.data.entries.length ? 'Nothing of the chosen kinds this month.' : 'Nothing scheduled this month.'} />
      {!calendar.isLoading ? [...days.entries()].map(([day, dayEntries]) => (
        <View key={day} style={{ gap: 8 }}>
          <Text style={{ color: colors.mutedText, fontWeight: '800', fontSize: 12, textTransform: 'uppercase' }}>{new Date(day).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</Text>
          {dayEntries.map((entry) => (
            <WorkspaceItem key={`${entry.kind}:${entry.id}`} onPress={() => onOpenEntry(entry)} accessibilityLabel={`${KIND_LABEL[entry.kind]}: ${entry.title}`}>
              <WorkspaceBadge label={KIND_LABEL[entry.kind]} tone={entry.kind === 'event' ? 'green' : 'amber'} />
              <Text style={{ color: colors.text, fontWeight: '800' }}>{entry.title}</Text>
              <Text style={{ color: colors.mutedText, fontSize: 12 }}>
                {new Date(entry.startsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}{entry.location ? ` · ${entry.location}` : ''}
              </Text>
            </WorkspaceItem>
          ))}
        </View>
      )) : null}
    </WorkspaceCard>
  );
}
