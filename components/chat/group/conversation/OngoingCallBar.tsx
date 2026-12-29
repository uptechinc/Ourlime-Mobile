import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Phone, Video } from 'lucide-react-native';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import { callKind } from '@/lib/calls/groupCallRules';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupCallCount } from '@/lib/hooks/useGroupCallCount';
import { peopleCount } from '@/lib/messaging/groupChatText';
import { groupCallService } from '@/lib/services/GroupCallService';
import { useGroupCallStore } from '@/lib/store/useGroupCallStore';
import type { GroupOngoingCall } from '@/lib/types/groupChat';

type OngoingCallBarProps = { chatId: string; name: string; call: GroupOngoingCall };

/** Under the header while a call goes on. Everyone in the group may join, also where only admins write. */
export default function OngoingCallBar({ chatId, name, call: { isVideo } }: OngoingCallBarProps) {
  const { colors } = useAppTheme();
  const count = useGroupCallCount(chatId);
  const isJoined = useGroupCallStore((state) => state.call?.chatId === chatId);
  const Icon = isVideo ? Video : Phone;
  const text = `Ongoing ${callKind(isVideo)}${count > 0 ? ` · ${peopleCount(count)}` : ''}`;
  return (
    <View style={[styles.bar, { backgroundColor: colors.successSurface, borderBottomColor: colors.border }]}>
      <Icon size={18} color={colors.successText} />
      <Text accessibilityLiveRegion="polite" numberOfLines={1} style={[styles.text, { color: colors.successText }]}>{text}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isJoined ? 'Open the call' : `Join the ${callKind(isVideo)}`}
        hitSlop={4}
        onPress={() => groupCallService.open({ action: 'join_call', chatId, name, isVideo })}
        android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
        style={styles.button}
      >
        <Text style={styles.buttonText}>{isJoined ? 'Open' : 'Join'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1, fontSize: 14, fontWeight: '600' },
  button: { minHeight: 40, minWidth: 72, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 20, overflow: 'hidden', backgroundColor: PROJECT_ACTION_GREEN },
  buttonText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
});
