import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarDays, MapPin } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { eventEnd, formatEventTime, mapSearchUrl, peopleByResponse } from '@/lib/chat/groupMessageFeatures';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import type { GroupEvent, GroupEventResponse } from '@/lib/types/groupChat';

type EventContentProps = {
  event: GroupEvent;
  viewerId: string;
  isOwn: boolean;
  /** Not saved yet: no answers. */
  isPending: boolean;
  onRespond: (response: GroupEventResponse) => void;
  onAddToCalendar: () => void;
  /** Left out where answers are not named. */
  onShowResponses?: () => void;
  onLongPress?: () => void;
};

const RESPONSES: readonly { value: GroupEventResponse; label: string }[] = [
  { value: 'going', label: 'Going' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'no', label: 'Can\'t go' },
];

const openMap = (place: string): void => {
  void Linking.openURL(mapSearchUrl(place)).catch(() => toast.error('The map could not be opened.'));
};

/** An event inside a message bubble, with the person's own answer. */
export default function EventContent({ event, viewerId, isOwn, isPending, onRespond, onAddToCalendar, onShowResponses, onLongPress }: EventContentProps) {
  const { colors } = useAppTheme();
  const text = isOwn ? '#ffffff' : colors.text;
  const quiet = isOwn ? 'rgba(255,255,255,0.85)' : colors.mutedText;
  const link = isOwn ? '#ffffff' : colors.accentText;
  const isOver = eventEnd(event) <= useMuteClock([eventEnd(event)]);
  const isClosed = event.isCancelled || isOver;
  const people = peopleByResponse(event);
  const answers = people.going.length + people.maybe.length + people.no.length;
  return (
    <View style={styles.event}>
      <View style={styles.line}>
        <CalendarDays size={20} color={link} />
        <Text style={[styles.title, { color: text, textDecorationLine: event.isCancelled ? 'line-through' : 'none' }]}>{event.title}</Text>
      </View>
      <Text style={{ color: text, fontSize: 14, lineHeight: 20 }}>{formatEventTime(event)}</Text>
      {event.isCancelled || isOver ? <Text style={{ color: quiet, fontSize: 13, fontWeight: '700' }}>{event.isCancelled ? 'Cancelled' : 'This event is over'}</Text> : null}
      {event.place ? (
        <Pressable accessibilityRole="link" accessibilityLabel={`${event.place}, open in maps`} onPress={() => openMap(event.place)} onLongPress={onLongPress} style={[styles.line, styles.tap]}>
          <MapPin size={16} color={link} />
          <Text style={[styles.place, { color: link }]}>{event.place}</Text>
        </Pressable>
      ) : null}
      {event.description ? <Text style={{ color: text, fontSize: 14, lineHeight: 20 }}>{event.description}</Text> : null}
      {isClosed ? null : (
        <View accessibilityRole="radiogroup" accessibilityLabel="Your answer" style={styles.answers}>
          {RESPONSES.map(({ value, label }) => {
            const isMine = event.responses[viewerId] === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityLabel={`${label}, ${people[value].length}`}
                accessibilityState={{ checked: isMine, disabled: isPending }}
                disabled={isPending}
                onPress={() => onRespond(value)}
                onLongPress={onLongPress}
                style={[styles.answer, { borderColor: isOwn ? 'rgba(255,255,255,0.7)' : isMine ? colors.accent : colors.border, backgroundColor: isMine ? (isOwn ? '#ffffff' : colors.successSurface) : 'transparent' }]}
              >
                <Text numberOfLines={1} style={{ color: isMine ? (isOwn ? '#047857' : colors.successText) : text, fontSize: 13, fontWeight: '700' }}>{label}</Text>
                <Text style={{ color: isMine ? (isOwn ? '#047857' : colors.successText) : quiet, fontSize: 12 }}>{people[value].length}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={styles.actions}>
        {answers > 0 && onShowResponses ? (
          <Pressable accessibilityRole="button" onPress={onShowResponses} onLongPress={onLongPress} style={styles.action}><Text style={[styles.actionText, { color: link }]}>See answers</Text></Pressable>
        ) : null}
        {isClosed || isPending ? null : (
          <Pressable accessibilityRole="button" onPress={onAddToCalendar} onLongPress={onLongPress} style={styles.action}><Text style={[styles.actionText, { color: link }]}>Add to calendar</Text></Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  event: { width: 256, maxWidth: '100%', gap: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tap: { minHeight: 44 },
  title: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  place: { flex: 1, fontSize: 14, lineHeight: 20, textDecorationLine: 'underline' },
  answers: { flexDirection: 'row', gap: 6, marginTop: 4 },
  answer: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderRadius: 12, borderWidth: 1 },
  actions: { flexDirection: 'row', justifyContent: 'space-around' },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  actionText: { fontSize: 14, fontWeight: '700' },
});
