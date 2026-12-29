import { StyleSheet, Text, View } from 'react-native';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type UnreadMarkProps = { count: number; mentions?: number; isMuted?: boolean };

/** Unread count, grey for a muted chat, with an @ in front when someone mentioned this person. Read out by the row itself. */
export default function UnreadMark({ count, mentions = 0, isMuted = false }: UnreadMarkProps) {
  const { colors } = useAppTheme();
  if (count === 0) return null;
  return (
    <View style={styles.marks}>
      {mentions > 0 ? (
        <View style={[styles.badge, { backgroundColor: isMuted ? colors.disabled : PROJECT_ACTION_GREEN }]}><Text style={[styles.text, { color: isMuted ? colors.secondaryText : '#ffffff' }]}>@</Text></View>
      ) : null}
      <View style={[styles.badge, { backgroundColor: isMuted ? colors.disabled : PROJECT_ACTION_GREEN }]}>
        <Text style={[styles.text, { color: isMuted ? colors.secondaryText : '#ffffff' }]}>{count > 99 ? '99+' : count}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  marks: { flexDirection: 'row', gap: 4 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 12, fontWeight: '700' },
});
