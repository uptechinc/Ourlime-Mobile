import { useState } from 'react';
import { Text, View } from 'react-native';
import { Megaphone } from 'lucide-react-native';
import CachedImage from '@/components/ui/CachedImage';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupChatKind } from '@/lib/types/groupChat';

type GroupChatAvatarProps = {
  name: string;
  /** The chat's own photo; the Community's is used when it has none. */
  imageUrl: string;
  communityImageUrl?: string;
  kind?: GroupChatKind;
  size?: number;
};

/** A chat's or Community's photo. Square with round corners, so it is never taken for a person. Decorative: the name is beside it. */
export default function GroupChatAvatar({ name, imageUrl, communityImageUrl = '', kind = 'group', size = 52 }: GroupChatAvatarProps) {
  const { colors } = useAppTheme();
  const [failedUrl, setFailedUrl] = useState('');
  const source = [imageUrl, kind === 'announcements' ? '' : communityImageUrl].find((url) => url && url !== failedUrl) ?? '';
  return (
    <View accessible={false} style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.successSurface }}>
      {source ? (
        <CachedImage uri={source} recyclingKey={source} contentFit="cover" style={{ width: size, height: size }} onError={() => setFailedUrl(source)} />
      ) : kind === 'announcements' ? (
        <Megaphone size={Math.round(size * 0.44)} color={colors.successText} />
      ) : (
        <Text style={{ color: colors.successText, fontSize: Math.round(size * 0.4), fontWeight: '800' }}>{(name.trim().charAt(0) || '#').toUpperCase()}</Text>
      )}
    </View>
  );
}
