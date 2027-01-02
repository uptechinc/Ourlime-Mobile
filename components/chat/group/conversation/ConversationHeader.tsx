import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, ChevronsUpDown, Phone, Search, Timer, X } from 'lucide-react-native';
import { ChatHeaderIdentitySkeleton } from '@/components/chat/ChatSkeletons';
import GroupChatAvatar from '@/components/chat/group/list/GroupChatAvatar';
import { PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { disappearLabel, peopleCount } from '@/lib/messaging/groupChatText';
import type { GroupChat, GroupChatSummary } from '@/lib/types/groupChat';

type ConversationHeaderProps = {
  chat: GroupChat | null;
  /** Shown until the chat itself is loaded. */
  row: GroupChatSummary | null;
  /** "Ana is typing", or ''. */
  typingText: string;
  onBack: () => void;
  onOpenInfo: () => void;
  onOpenSearch: () => void;
  /** Left out when this is the only group of the Community here. */
  onSwitchGroup?: () => void;
  /** Left out where this person may not start a call, and while one goes on: that has a bar of its own. */
  onCall?: () => void;
};

/** Photo, name, and the Community with its number of people, or who is typing. A tap opens chat info. */
export default function ConversationHeader({ chat, row, typingText, onBack, onOpenInfo, onOpenSearch, onSwitchGroup, onCall }: ConversationHeaderProps) {
  const { colors } = useAppTheme();
  const shown = chat ?? row;
  const about = shown ? [shown.communityTitle, chat ? peopleCount(chat.memberCount) : ''].filter(Boolean).join(' · ') : '';
  const disappearText = chat?.disappearAfterMs ? `, messages disappear after ${disappearLabel(chat.disappearAfterMs)}` : '';
  return (
    <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <ProjectIconButton size={44} accessibilityLabel="Go back" onPress={onBack}><ArrowLeft size={24} color={colors.icon} /></ProjectIconButton>
      {shown ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${shown.name}, ${typingText || about}${disappearText}`} accessibilityHint="Opens group info" onPress={onOpenInfo} android_ripple={PROJECT_RIPPLE} style={styles.identity}>
          <GroupChatAvatar name={shown.name} imageUrl={shown.imageUrl} communityImageUrl={shown.communityImageUrl} kind={shown.kind} size={40} />
          <View style={styles.copy}>
            <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>{shown.name}</Text>
            <View style={styles.about}>
              {disappearText ? <Timer size={13} color={colors.mutedText} /> : null}
              <Text numberOfLines={1} style={{ flexShrink: 1, color: typingText ? colors.accentText : colors.mutedText, fontSize: 13 }}>{typingText || about}</Text>
            </View>
          </View>
        </Pressable>
      ) : <ChatHeaderIdentitySkeleton />}
      {onSwitchGroup ? <ProjectIconButton size={44} accessibilityLabel={`Other groups in ${shown?.communityTitle || 'this Community'}`} onPress={onSwitchGroup}><ChevronsUpDown size={22} color={colors.icon} /></ProjectIconButton> : null}
      {onCall ? <ProjectIconButton size={44} accessibilityLabel="Call this group" onPress={onCall}><Phone size={22} color={colors.icon} /></ProjectIconButton> : null}
      <ProjectIconButton accessibilityLabel="Search this group" onPress={onOpenSearch} isDisabled={!shown}><Search size={22} color={colors.icon} /></ProjectIconButton>
    </View>
  );
}

type ConversationSearchHeaderProps = { text: string; onChangeText: (text: string) => void; onClose: () => void };

export function ConversationSearchHeader({ text, onChangeText, onClose }: ConversationSearchHeaderProps) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <ProjectIconButton size={44} accessibilityLabel="Close search" onPress={onClose}><ArrowLeft size={24} color={colors.icon} /></ProjectIconButton>
      <TextInput autoFocus value={text} onChangeText={onChangeText} placeholder="Search this group" placeholderTextColor={colors.mutedText} accessibilityLabel="Search this group" returnKeyType="search" autoCorrect={false} maxLength={100} style={[styles.input, { color: colors.text }]} />
      {text ? <ProjectIconButton accessibilityLabel="Clear search" onPress={() => onChangeText('')}><X size={20} color={colors.icon} /></ProjectIconButton> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  identity: { flex: 1, minWidth: 0, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, marginLeft: 4, borderRadius: 12 },
  copy: { flex: 1, minWidth: 0 },
  name: { fontSize: 17, fontWeight: '800' },
  about: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 8, fontSize: 16 },
});
