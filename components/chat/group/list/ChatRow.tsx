import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BellOff, Check, CheckCheck, Phone, Pin, Video } from 'lucide-react-native';
import UserAvatar from '@/components/ui/UserAvatar';
import { callKind } from '@/lib/calls/groupCallRules';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { chatListTime, communityPreview, type ChatListItem, type PersonChatItem } from '@/lib/messaging/chatList';
import { ACTIVITY_STATUS_COLORS, ACTIVITY_STATUS_LABELS, type ActivityStatus } from '@/lib/services/PresenceService';
import { sharedContentMessageService } from '@/lib/services/SharedContentMessageService';
import GroupChatAvatar from './GroupChatAvatar';
import UnreadMark from './UnreadMark';

const SYSTEM_PREVIEWS: { [message: string]: string } = {
  '[SYS:CALL_ENDED]': 'Call ended',
  '[SYS:VOICE_CALL_INVITE]': 'Voice call',
  '[SYS:VIDEO_CALL_INVITE]': 'Video call',
};

function personPreview({ person }: PersonChatItem, viewerId: string): string {
  const message = person.lastMessage;
  if (!message) return person.userName ? `@${person.userName}` : '';
  return SYSTEM_PREVIEWS[message] ?? sharedContentMessageService.getConversationListPreview(message, person.lastMessageSenderId === viewerId) ?? message;
}

type ChatRowProps = {
  item: ChatListItem;
  viewerId: string;
  /** 1:1 chats only. */
  activity?: ActivityStatus;
  /** Off where the name would only repeat: under the Community's own heading, or when all chats are of one Community. */
  showCommunity: boolean;
  isSelecting?: boolean;
  isSelected?: boolean;
  onPress: (item: ChatListItem) => void;
  onLongPress?: (item: ChatListItem) => void;
};

/** One chat of the list: a person, or a community chat with its Community's name beside it. */
function ChatRow({ item, viewerId, activity = 'offline', showCommunity, isSelecting = false, isSelected = false, onPress, onLongPress }: ChatRowProps) {
  const { colors } = useAppTheme();
  const isUnread = item.unreadCount > 0;
  const call = item.kind === 'community' ? item.chat.ongoingCall : undefined;
  const CallIcon = call?.isVideo ? Video : Phone;
  const preview = item.kind === 'person' ? personPreview(item, viewerId) : call ? `Ongoing ${callKind(call.isVideo)}` : communityPreview(item.chat, viewerId);
  const communityTitle = item.kind === 'community' && showCommunity ? item.chat.communityTitle : '';
  const mentions = item.kind === 'community' ? item.chat.mentionCount : 0;
  const time = chatListTime(item.activityAt);
  const isSentByViewer = item.kind === 'person' && item.person.lastMessageSenderId === viewerId && Boolean(item.person.lastMessage);
  const isBusy = item.kind === 'person' && activity !== 'online' && activity !== 'offline';
  const label = [
    communityTitle ? `${item.title} in ${communityTitle}` : item.title,
    item.kind === 'person' && activity !== 'offline' ? ACTIVITY_STATUS_LABELS[activity].toLowerCase() : '',
    isUnread ? `${item.unreadCount} unread${mentions > 0 ? ', you were mentioned' : ''}` : '',
    preview, time, item.isPinned ? 'pinned' : '', item.isMuted ? 'muted' : '',
  ].filter(Boolean).join(', ');

  let status: ReactNode = null;
  if (item.kind === 'person') {
    status = <View style={[styles.dot, { backgroundColor: ACTIVITY_STATUS_COLORS[activity], borderColor: colors.surface }]} />;
  }

  return (
    <Pressable
      onPress={() => onPress(item)}
      onLongPress={onLongPress ? () => onLongPress(item) : undefined}
      delayLongPress={220}
      android_ripple={{ color: colors.control }}
      accessibilityRole={isSelecting ? 'checkbox' : 'button'}
      accessibilityState={isSelecting ? { checked: isSelected } : undefined}
      accessibilityLabel={label}
      accessibilityHint={onLongPress && !isSelecting ? 'Hold to choose chats' : undefined}
      style={[styles.row, { backgroundColor: isSelected ? colors.control : colors.surface }]}
    >
      <View>
        {item.kind === 'person'
          ? <UserAvatar userId={item.person.uid} profileImage={item.person.profilePicture} firstName={item.person.firstName || item.person.userName || 'U'} size={52} />
          : <GroupChatAvatar name={item.title} imageUrl={item.chat.imageUrl} communityImageUrl={item.chat.communityImageUrl} kind={item.chat.kind} />}
        {isSelected ? <View style={[styles.tick, { backgroundColor: colors.accent, borderColor: colors.surface }]}><Check size={14} strokeWidth={3} color={colors.onAccent} /></View> : status}
      </View>

      <View style={styles.copy}>
        <View style={styles.line}>
          <View style={styles.nameGroup}>
            <Text numberOfLines={1} style={[styles.name, { color: colors.text, fontWeight: isUnread ? '800' : '600' }]}>{item.title}</Text>
            {communityTitle ? <Text numberOfLines={1} style={[styles.community, { color: colors.mutedText }]}>{communityTitle}</Text> : null}
            {isBusy ? <Text numberOfLines={1} style={[styles.activity, { color: ACTIVITY_STATUS_COLORS[activity] }]}>{ACTIVITY_STATUS_LABELS[activity]}</Text> : null}
          </View>
          <Text style={[styles.time, { color: isUnread && !item.isMuted ? colors.accentText : colors.mutedText, fontWeight: isUnread ? '700' : '400' }]}>{time}</Text>
        </View>
        <View style={styles.line}>
          <View style={styles.previewGroup}>
            {isSentByViewer && item.kind === 'person' ? (
              item.person.lastMessageReadByPeer ? <CheckCheck size={16} color="#3b82f6" /> : <Check size={16} color={colors.mutedText} />
            ) : null}
            {call ? <CallIcon size={16} color={colors.accentText} /> : null}
            <Text numberOfLines={1} style={[styles.preview, { color: call ? colors.accentText : isUnread ? colors.secondaryText : colors.mutedText, fontWeight: call || isUnread ? '600' : '400' }]}>{preview}</Text>
          </View>
          {item.isMuted ? <BellOff size={16} color={colors.mutedText} /> : null}
          {item.isPinned ? <Pin size={16} color={colors.mutedText} /> : null}
          <UnreadMark count={item.unreadCount} mentions={mentions} isMuted={item.isMuted} />
        </View>
      </View>
    </Pressable>
  );
}

export default memo(ChatRow);

const styles = StyleSheet.create({
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  dot: { position: 'absolute', bottom: 1, right: 1, width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  tick: { position: 'absolute', bottom: -4, right: -4, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameGroup: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  previewGroup: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 20 },
  community: { flexShrink: 20, fontSize: 13 },
  name: { flexShrink: 1, fontSize: 16 },
  activity: { fontSize: 12, fontWeight: '700' },
  time: { fontSize: 12 },
  preview: { flex: 1, fontSize: 14 },
});
