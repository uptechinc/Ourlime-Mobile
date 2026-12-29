import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { countVoters, nextVote } from '@/components/chat/group/conversation/conversationRules';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupPoll } from '@/lib/types/groupChat';

type PollContentProps = {
  poll: GroupPoll;
  viewerId: string;
  isOwn: boolean;
  /** Not saved yet: no voting. */
  isPending: boolean;
  onVote: (optionIds: string[]) => void;
  onShowVotes: () => void;
  /** Opens the message menu. */
  onLongPress?: () => void;
};

/** A poll inside a message bubble. A tap votes, a second tap on the same option takes the vote back. */
export default function PollContent({ poll, viewerId, isOwn, isPending, onVote, onShowVotes, onLongPress }: PollContentProps) {
  const { colors } = useAppTheme();
  const text = isOwn ? '#ffffff' : colors.text;
  const quiet = isOwn ? 'rgba(255,255,255,0.85)' : colors.mutedText;
  const track = isOwn ? 'rgba(255,255,255,0.3)' : colors.control;
  const fill = isOwn ? '#ffffff' : colors.accent;
  const voters = countVoters(poll);
  const isLocked = poll.closed || isPending;
  return (
    <View style={styles.poll}>
      <Text style={[styles.question, { color: text }]}>{poll.question}</Text>
      <Text style={[styles.note, { color: quiet }]}>{poll.closed ? 'Poll closed' : poll.allowMultiple ? 'Choose one or more' : 'Choose one'}</Text>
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
              {poll.closed && !isMine ? null : <Ionicons name={isMine ? 'checkmark-circle' : poll.allowMultiple ? 'square-outline' : 'ellipse-outline'} size={20} color={isMine ? fill : quiet} />}
              <Text style={[styles.optionText, { color: text, fontWeight: isMine ? '700' : '500' }]}>{option.text}</Text>
              <Text style={[styles.count, { color: quiet }]}>{votes.length}</Text>
            </View>
            <View style={[styles.bar, { backgroundColor: track }]}><View style={{ width: `${share}%`, height: 4, borderRadius: 2, backgroundColor: fill }} /></View>
          </Pressable>
        );
      })}
      {voters > 0 ? (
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
