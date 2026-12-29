import { Pressable, Text } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import SectionLabel from '../info/SectionLabel';
import GroupChatAvatar from './GroupChatAvatar';

type CommunityHeadingRowProps = { title: string; imageUrl: string; /** Left out for the groups outside any Community. */ onPress?: () => void };

/** A Community above its chats, under the Groups chip; opens all its chats. */
export default function CommunityHeadingRow({ title, imageUrl, onPress }: CommunityHeadingRowProps) {
  const { colors } = useAppTheme();
  if (!onPress) return <SectionLabel text={title} />;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={`${title}, all groups`} onPress={onPress} android_ripple={{ color: colors.control }}
      style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}
    >
      <GroupChatAvatar name={title} imageUrl={imageUrl} size={28} />
      <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 15, fontWeight: '800' }}>{title}</Text>
      <ChevronRight size={20} color={colors.mutedText} />
    </Pressable>
  );
}
