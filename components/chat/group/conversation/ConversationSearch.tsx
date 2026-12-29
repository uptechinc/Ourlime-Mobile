import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Search, Star } from 'lucide-react-native';
import { describeGroupMessage, formatMoment } from '@/components/chat/group/conversation/conversationRules';
import type { ConversationPeople } from '@/components/chat/group/conversation/conversationTypes';
import { useConversationSearch } from '@/components/chat/group/conversation/useConversationSearch';
import SheetNote from '@/components/chat/group/info/SheetNote';
import { PROJECT_RIPPLE, ProjectEmptyState } from '@/components/projectManagement/ProjectUiParts';
import { Skeleton, SkeletonCircle } from '@/components/ui/Skeleton';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { GroupMessage } from '@/lib/types/groupChat';

type ConversationSearchProps = {
  chatId: string;
  userId: string;
  /** What is typed in the header. */
  text: string;
  loadedMessages: readonly GroupTimelineMessage[];
  starredIds: ReadonlySet<string>;
  people: ConversationPeople;
  onOpen: (messageId: string) => void;
  /** The screen itself is titled "Starred messages". */
  isTitleHidden?: boolean;
};

/** Over the conversation while searching: matches, or the starred messages before anything is typed. */
export default function ConversationSearch({ chatId, userId, text, loadedMessages, starredIds, people, onOpen, isTitleHidden = false }: ConversationSearchProps) {
  const { colors } = useAppTheme();
  const { kind, messages, isLoading, errorMessage, isLocalOnly, retry } = useConversationSearch(chatId, userId, text, loadedMessages, starredIds);

  const renderMessage = ({ item }: { item: GroupMessage }) => {
    const sender = people.get(item.senderId);
    const name = item.senderId === userId ? 'You' : sender?.name || item.senderName || 'Someone';
    const preview = describeGroupMessage(item);
    const moment = `${item.importedBy ? 'Imported · ' : ''}${formatMoment(item.timestamp)}`;
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${moment}: ${preview}`} onPress={() => onOpen(item.id)} android_ripple={PROJECT_RIPPLE} style={styles.row}>
        <UserAvatar userId={item.senderId} profileImage={sender?.image || item.senderImage} firstName={sender?.name || item.senderName} size={36} />
        <View style={styles.copy}>
          <View style={styles.line}>
            <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>{name}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{moment}</Text>
          </View>
          <Text numberOfLines={2} style={{ color: colors.secondaryText, fontSize: 14, lineHeight: 20 }}>{preview}</Text>
        </View>
      </Pressable>
    );
  };

  if (isLoading) {
    return (
      <View accessibilityLabel="Searching" style={styles.fill}>
        {[0, 1, 2, 3].map((row) => (
          <View key={row} style={styles.row}>
            <SkeletonCircle size={36} />
            <View style={[styles.copy, styles.bars]}><Skeleton width="40%" height={14} /><Skeleton width="80%" height={14} /></View>
          </View>
        ))}
      </View>
    );
  }
  if (errorMessage) return <ProjectEmptyState icon={<Search size={28} color={colors.mutedText} />} title={errorMessage} actionLabel="Try again" onAction={retry} />;
  if (messages.length === 0) {
    return kind === 'starred'
      ? <ProjectEmptyState icon={<Star size={28} color={colors.mutedText} />} title="No starred messages yet" hint="Hold a message and choose Star to find it here." />
      : <ProjectEmptyState icon={<Search size={28} color={colors.mutedText} />} title="Nothing found" hint={isLocalOnly ? 'No connection: only messages on this phone were searched.' : undefined} />;
  }
  return (
    <View style={styles.fill}>
      <FlashList
        data={messages}
        keyExtractor={(message) => message.id}
        keyboardShouldPersistTaps="handled"
        renderItem={renderMessage}
        ListHeaderComponent={kind === 'starred' && !isTitleHidden ? <Text accessibilityRole="header" style={[styles.heading, { color: colors.mutedText }]}>Starred messages</Text> : isLocalOnly ? <SheetNote text="No connection: only messages on this phone were searched." /> : null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  heading: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, fontSize: 13, fontWeight: '700' },
  row: { minHeight: 64, flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  copy: { flex: 1, minWidth: 0 },
  bars: { gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: '700' },
});
