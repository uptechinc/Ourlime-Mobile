import type { ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MapPin } from 'lucide-react-native';
import { toast } from 'sonner-native';
import UserAvatar from '@/components/ui/UserAvatar';
import { locationTitle, mapUrl } from '@/lib/chat/groupMessageFeatures';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupContact, GroupLocation } from '@/lib/types/groupChat';

type CardProps = { isOwn: boolean; onLongPress?: () => void };
type SharedCardProps = CardProps & { kind: string; title: string; detail?: string; leading: ReactNode; actionLabel: string; accessibilityLabel: string; onOpen: () => void };

function SharedCard({ isOwn, onLongPress, kind, title, detail, leading, actionLabel, accessibilityLabel, onOpen }: SharedCardProps) {
  const { colors } = useAppTheme();
  const quiet = isOwn ? 'rgba(255,255,255,0.85)' : colors.mutedText;
  return (
    <View style={styles.card}>
      <View style={styles.line}>
        {leading}
        <View style={styles.copy}>
          <Text style={{ color: quiet, fontSize: 12 }}>{kind}</Text>
          <Text numberOfLines={3} style={[styles.title, { color: isOwn ? '#ffffff' : colors.text }]}>{title}</Text>
          {detail ? <Text numberOfLines={1} style={{ color: quiet, fontSize: 13 }}>{detail}</Text> : null}
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onOpen} onLongPress={onLongPress} style={styles.open}>
        <Text style={{ color: isOwn ? '#ffffff' : colors.accentText, fontSize: 14, fontWeight: '700' }}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

/** A place inside a message bubble. */
export function LocationContent({ location, ...card }: CardProps & { location: GroupLocation }) {
  const { colors } = useAppTheme();
  const title = locationTitle(location);
  return (
    <SharedCard
      {...card} kind="Location" title={title} leading={<MapPin size={24} color={card.isOwn ? '#ffffff' : colors.accentText} />}
      actionLabel="Open map" accessibilityLabel={`Open ${title} in maps`}
      onOpen={() => void Linking.openURL(mapUrl(location)).catch(() => toast.error('The map could not be opened.'))}
    />
  );
}

/** Somebody's Ourlime profile inside a message bubble. */
export function ContactContent({ contact, ...card }: CardProps & { contact: GroupContact }) {
  const router = useRouter();
  return (
    <SharedCard
      {...card} kind="Contact" title={contact.name || 'Member'} detail={contact.userName ? `@${contact.userName}` : undefined}
      leading={<UserAvatar userId={contact.userId} profileImage={contact.profileImage} firstName={contact.name} size={40} />}
      actionLabel="View profile" accessibilityLabel={`View profile of ${contact.name || 'this person'}`}
      onOpen={() => router.push({ pathname: '/profile/[username]', params: { username: contact.userName || contact.userId } })}
    />
  );
}

const styles = StyleSheet.create({
  card: { width: 240, maxWidth: '100%' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  open: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
