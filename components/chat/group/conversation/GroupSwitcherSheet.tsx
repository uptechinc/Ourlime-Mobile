import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { UsersRound } from 'lucide-react-native';
import GroupChatAvatar from '@/components/chat/group/list/GroupChatAvatar';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { siblingGroups } from '@/lib/chat/groupMessageFeatures';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { communityChatsRoute, groupChatRoute } from '@/lib/navigation/groupChatRoutes';

type GroupSwitcherSheetProps = { communityId: string; communityTitle: string; chatId: string; onClose: () => void };

/** The other groups of the same Community, one tap away. */
export default function GroupSwitcherSheet({ communityId, communityTitle, chatId, onClose }: GroupSwitcherSheetProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { rows } = useGroupChatRows();
  return (
    <PickerSheet visible title={communityTitle || 'Community'} onClose={onClose}>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
        {siblingGroups(rows, communityId).map((row) => (
          <PickerRow
            key={row.chatId}
            label={row.name}
            accessibilityLabel={`${row.name}${row.unreadCount > 0 ? `, ${row.unreadCount} unread` : ''}`}
            leading={<GroupChatAvatar name={row.name} imageUrl={row.imageUrl} communityImageUrl={row.communityImageUrl} kind={row.kind} size={32} />}
            trailing={row.unreadCount > 0 && row.chatId !== chatId ? (
              <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: '#047857' }}>
                <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '800' }}>{row.unreadCount > 99 ? '99+' : row.unreadCount}</Text>
              </View>
            ) : null}
            isSelected={row.chatId === chatId}
            onPress={() => { onClose(); if (row.chatId !== chatId) router.replace(groupChatRoute(row.chatId)); }}
          />
        ))}
        <PickerRow role="button" label="All groups of this Community" leading={<UsersRound size={20} color={colors.icon} />} onPress={() => { onClose(); router.push(communityChatsRoute(communityId)); }} />
      </ScrollView>
    </PickerSheet>
  );
}
