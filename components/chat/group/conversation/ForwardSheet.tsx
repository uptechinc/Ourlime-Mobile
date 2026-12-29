import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Check, Forward } from 'lucide-react-native';
import { describeGroupMessage } from '@/components/chat/group/conversation/conversationRules';
import { useForwardTargets, type ForwardState, type ForwardTarget } from '@/components/chat/group/conversation/useForwardTargets';
import SheetNote from '@/components/chat/group/info/SheetNote';
import SheetSearch from '@/components/chat/group/info/SheetSearch';
import GroupChatAvatar from '@/components/chat/group/list/GroupChatAvatar';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupMessage } from '@/lib/types/groupChat';

/** A send must not scroll the list. */
const STAY_IN_PLACE = { disabled: true } as const;

type ForwardSheetProps = { messages: readonly GroupMessage[]; userId: string; chatId: string; onClose: () => void };
type TargetRowProps = { target: ForwardTarget; state: ForwardState | undefined; onSend: () => void };

/** Sending messages on to 1:1 and community chats. Only the Send button sends, so a scroll never does. */
export default function ForwardSheet({ messages, userId, chatId, onClose }: ForwardSheetProps) {
  const { colors } = useAppTheme();
  const [search, setSearch] = useState('');
  const preview = messages.length === 1 ? describeGroupMessage(messages[0]) : `${messages.length} messages`;
  const { targets, isLoading, states, send } = useForwardTargets(userId, chatId, messages, search);
  return (
    <PickerSheet visible isTall title="Forward to" actionLabel="Done" onClose={onClose}>
      <View accessible accessibilityLabel={`Forwarding: ${preview}`} style={[styles.preview, { backgroundColor: colors.control }]}>
        <Forward size={18} color={colors.icon} />
        <Text numberOfLines={2} style={[styles.previewText, { color: colors.secondaryText }]}>{preview}</Text>
      </View>
      <SheetSearch value={search} onChange={setSearch} placeholder="Search chats" />
      <View style={styles.fill}>
        <FlashList
          data={targets}
          extraData={states}
          maintainVisibleContentPosition={STAY_IN_PLACE}
          keyExtractor={(target) => target.key}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <TargetRow target={item} state={states[item.key]} onSend={() => void send(item)} />}
          ListEmptyComponent={<SheetNote text={isLoading ? 'Loading your chats…' : search.trim() ? 'No chat matches.' : 'You have no other chats yet.'} />}
        />
      </View>
    </PickerSheet>
  );
}

function TargetRow({ target, state, onSend }: TargetRowProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.row}>
      {target.group
        ? <GroupChatAvatar name={target.name} imageUrl={target.image} communityImageUrl={target.group.communityImageUrl} kind={target.group.kind} size={40} />
        : <UserAvatar userId={target.id} profileImage={target.image} firstName={target.name} size={40} />}
      <View style={styles.copy}>
        <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>{target.name}</Text>
        {target.detail ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>{target.detail}</Text> : null}
      </View>
      {state === 'sent' ? (
        <View accessible accessibilityLabel={`Sent to ${target.name}`} style={styles.sent}>
          <Check size={18} color={colors.accentText} />
          <Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>Sent</Text>
        </View>
      ) : <ProjectButton isCompact label="Send" busyLabel="Sending…" isBusy={state === 'sending'} accessibilityLabel={`Forward to ${target.name}`} onPress={onSend} />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12 },
  previewText: { flex: 1, fontSize: 14, lineHeight: 20 },
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  copy: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, fontWeight: '600' },
  sent: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12 },
});
