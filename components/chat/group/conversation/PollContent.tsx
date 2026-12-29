import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { countVoters, nextVote } from '@/components/chat/group/conversation/conversationRules';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { formatEventMoment } from '@/lib/chat/groupMessageFeatures';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import { isGroupPollClosed } from '@/lib/messaging/groupTimeline';
import { GROUP_CHAT_LIMITS, type GroupPoll } from '@/lib/types/groupChat';

type PollContentProps = {
  poll: GroupPoll;
  viewerId: string;
  isOwn: boolean;
  /** Not saved yet: no voting. */
  isPending: boolean;
  onVote: (optionIds: string[]) => void;
  /** Left out where votes are not named. */
  onShowVotes?: () => void;
  /** Left out when no options can be added. */
  onAddOption?: () => void;
  /** Opens the message menu. */
  onLongPress?: () => void;
};

/** A poll inside a message bubble. A tap votes, a second tap on the same option takes the vote back. */
export default function PollContent({ poll, viewerId, isOwn, isPending, onVote, onShowVotes, onAddOption, onLongPress }: PollContentProps) {
  const { colors } = useAppTheme();
  const text = isOwn ? '#ffffff' : colors.text;
  const quiet = isOwn ? 'rgba(255,255,255,0.85)' : colors.mutedText;
  const track = isOwn ? 'rgba(255,255,255,0.3)' : colors.control;
  const fill = isOwn ? '#ffffff' : colors.accent;
  const voters = countVoters(poll);
  const isClosed = isGroupPollClosed(poll, useMuteClock([poll.closesAt]));
  const isLocked = isClosed || isPending;
  const note = [isClosed ? 'Poll closed' : poll.allowMultiple ? 'Choose one or more' : 'Choose one', !isClosed && poll.closesAt ? `Closes ${formatEventMoment(poll.closesAt)}` : '', poll.hidesVoters ? 'Names are hidden' : ''].filter(Boolean).join(' · ');
  return (
    <View style={styles.poll}>
      <Text style={[styles.question, { color: text }]}>{poll.question}</Text>
      <Text style={[styles.note, { color: quiet }]}>{note}</Text>
      {poll.options.map((option) => {
        const votes = poll.votes[option.id] ?? [];
        const isMine = votes.includes(viewerId);
        const share = voters === 0 ? 0 : Math.round((votes.length / voters) * 100);
        return (
          <Pressable
            key={option.id}
            accessibilityRole={poll.allowMultiple ? 'checkbox' : 'radio'}
            accessibilityLabel={`${option.text}, ${votes.length} ${votes.length === 1 ? 'vote' : 'votes'}`}
            accessibilityState={{ checked: isMine, disabled: isLocked }}
            disabled={isLocked}
            onPress={() => onVote(nextVote(poll, option.id, viewerId))}
            onLongPress={onLongPress}
            style={styles.option}
          >
            <View style={styles.optionLine}>
              {isClosed && !isMine ? null : <Ionicons name={isMine ? 'checkmark-circle' : poll.allowMultiple ? 'square-outline' : 'ellipse-outline'} size={20} color={isMine ? fill : quiet} />}
              <Text style={[styles.optionText, { color: text, fontWeight: isMine ? '700' : '500' }]}>{option.text}</Text>
              <Text style={[styles.count, { color: quiet }]}>{votes.length}</Text>
            </View>
            <View style={[styles.bar, { backgroundColor: track }]}><View style={{ width: `${share}%`, height: 4, borderRadius: 2, backgroundColor: fill }} /></View>
          </Pressable>
        );
      })}
      {onAddOption && !isLocked && poll.options.length < GROUP_CHAT_LIMITS.pollOptions ? (
        <Pressable accessibilityRole="button" onPress={onAddOption} onLongPress={onLongPress} style={styles.votes}>
          <Text style={[styles.votesText, { color: isOwn ? '#ffffff' : colors.accentText }]}>Add an option</Text>
        </Pressable>
      ) : null}
      {voters > 0 && (!onShowVotes || poll.hidesVoters) ? <Text style={[styles.note, { color: quiet, textAlign: 'center' }]}>{voters === 1 ? '1 person voted' : `${voters} people voted`}</Text> : null}
      {voters > 0 && onShowVotes && !poll.hidesVoters ? (
        <Pressable accessibilityRole="button" onPress={onShowVotes} onLongPress={onLongPress} style={styles.votes}>
          <Text style={[styles.votesText, { color: isOwn ? '#ffffff' : colors.accentText }]}>{`See ${voters} ${voters === 1 ? 'vote' : 'votes'}`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  poll: { width: 248, maxWidth: '100%' },
  question: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  note: { fontSize: 12, marginTop: 4, marginBottom: 4 },
  option: { minHeight: 44, justifyContent: 'center', gap: 4, paddingVertical: 4 },
  optionLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionText: { flex: 1, fontSize: 15, lineHeight: 20 },
  count: { fontSize: 13, fontWeight: '600' },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  votes: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  votesText: { fontSize: 14, fontWeight: '700' },
});
