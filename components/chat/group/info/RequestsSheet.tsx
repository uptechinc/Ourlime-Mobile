import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Check, CheckCheck, RotateCcw, X } from 'lucide-react-native';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatRequests } from '@/lib/hooks/useGroupChatRequests';
import { peopleCount } from '@/lib/messaging/groupChatText';
import type { GroupChatRequest } from '@/lib/types/groupChat';
import SheetNote from './SheetNote';

/** Up to this many are drawn at their own height; more scroll in a tall sheet. */
const SHORT_LIST = 5;

type RequestsSheetProps = {
  visible: boolean;
  chatId: string;
  chatName: string;
  /** The screen behind refreshes its count here. */
  onClose: () => void;
};

/** People who asked to join a chat, each to let in or turn down. */
export default function RequestsSheet(props: RequestsSheetProps) {
  return props.visible ? <RequestsContent {...props} /> : null;
}

function RequestsContent({ chatId, chatName, onClose }: RequestsSheetProps) {
  const { colors } = useAppTheme();
  const { requests, isLoading, errorMessage, reload, review, approveAll, isApprovingAll } = useGroupChatRequests(chatId, true);
  const answer = async (request: GroupChatRequest, approve: boolean): Promise<void> => {
    const isLast = requests.length === 1;
    if (await review(request, approve) && isLast) onClose();
  };
  const letEveryoneIn = async (): Promise<void> => {
    if (await approveAll() === 0) onClose();
  };
  const renderRequest = ({ item }: { item: GroupChatRequest }) => (
    <View style={styles.row}>
      <UserAvatar userId={item.userId} profileImage={item.profileImage} firstName={item.name} size={40} />
      <View style={styles.copy}>
        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{item.name}</Text>
        {item.userName ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>@{item.userName}</Text> : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Decline ${item.name}`} disabled={isApprovingAll} onPress={() => void answer(item, false)} style={[styles.button, { backgroundColor: colors.control }]}><X size={20} color={colors.icon} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Let ${item.name} join`} disabled={isApprovingAll} onPress={() => void answer(item, true)} style={[styles.button, { backgroundColor: PROJECT_ACTION_GREEN }]}><Check size={20} color="#ffffff" /></Pressable>
    </View>
  );
  return (
    <PickerSheet visible title={`Waiting to join ${chatName}`} onClose={onClose} isTall={requests.length > SHORT_LIST}>
      {requests.length > 1 || isApprovingAll ? <PickerRow role="button" label={isApprovingAll ? 'Letting everyone in…' : 'Approve all'} detail={peopleCount(requests.length)} leading={isApprovingAll ? <ActivityIndicator color={colors.accent} /> : <CheckCheck size={20} color={colors.accentText} />} isDisabled={isApprovingAll} onPress={() => void letEveryoneIn()} /> : null}
      {errorMessage ? (
        <>
          <SheetNote text={errorMessage} />
          <PickerRow role="button" label="Try again" leading={<RotateCcw size={20} color={colors.icon} />} onPress={() => void reload()} />
        </>
      ) : null}
      {isLoading ? <ActivityIndicator accessibilityLabel="Loading requests" color={colors.accent} style={{ paddingVertical: 24 }} /> : requests.length === 0 ? (
        errorMessage ? null : <SheetNote text="Nobody is waiting." />
      ) : requests.length <= SHORT_LIST ? (
        requests.map((request) => <View key={request.userId}>{renderRequest({ item: request })}</View>)
      ) : (
        <View style={{ flex: 1 }}>
          <FlashList data={requests} keyExtractor={(request) => request.userId} renderItem={renderRequest} />
        </View>
      )}
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  copy: { flex: 1, minWidth: 0 },
  button: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
