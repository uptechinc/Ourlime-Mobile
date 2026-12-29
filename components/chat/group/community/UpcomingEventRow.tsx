import { Pressable, StyleSheet, Text, View } from 'react-native';
import { format } from 'date-fns';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { upcomingEventTime } from '@/lib/messaging/communityHome';
import type { GroupUpcomingEvent } from '@/lib/types/groupChat';

type UpcomingEventRowProps = { entry: GroupUpcomingEvent; viewerId: string; onOpen: (entry: GroupUpcomingEvent) => void };

const RESPONSE_LABELS = { going: 'Going', maybe: 'Maybe', no: 'Not going' } as const;

/** One of the next events in the person's groups. It opens its message, where people answer. */
export default function UpcomingEventRow({ entry, viewerId, onOpen }: UpcomingEventRowProps) {
  const { colors } = useAppTheme();
  const { event } = entry;
  const response = event.responses[viewerId];
  const detail = [upcomingEventTime(event.startsAt), event.place, entry.chatName].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={[event.title, format(event.startsAt, 'd MMMM'), detail, response ? RESPONSE_LABELS[response] : ''].filter(Boolean).join(', ')}
      onPress={() => onOpen(entry)} android_ripple={{ color: colors.control }} style={styles.row}
    >
      <View style={[styles.date, { backgroundColor: colors.successSurface }]}>
        <Text style={{ color: colors.successText, fontSize: 11, fontWeight: '700' }}>{format(event.startsAt, 'MMM')}</Text>
        <Text style={{ color: colors.successText, fontSize: 18, lineHeight: 22, fontWeight: '800' }}>{format(event.startsAt, 'd')}</Text>
      </View>
      <View style={styles.copy}>
        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{event.title}</Text>
        <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 14 }}>{detail}</Text>
      </View>
      {response ? <Text style={{ color: response === 'going' ? colors.accentText : colors.mutedText, fontSize: 13, fontWeight: '600' }}>{RESPONSE_LABELS[response]}</Text> : null}
    </Pressable>
  );
}

/** The sizes of ChatRow, so the text lines up with the chats. */
const styles = StyleSheet.create({
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  date: { width: 52, height: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
});
