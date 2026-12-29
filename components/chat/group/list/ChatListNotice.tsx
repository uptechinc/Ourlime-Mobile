import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ChatListNoticeProps = {
  Icon: LucideIcon;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  isError?: boolean;
};

/** An empty list, or one that could not load: what happened and the one next step. */
export default function ChatListNotice({ Icon, title, message, actionLabel, onAction, isError = false }: ChatListNoticeProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.notice}>
      <Icon size={32} color={isError ? colors.destructiveText : colors.mutedText} />
      <Text accessibilityRole={isError ? 'alert' : 'header'} style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.message, { color: colors.mutedText }]}>{message}</Text>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} style={[styles.action, { backgroundColor: PROJECT_ACTION_GREEN }]}>
          <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '700' }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 48 },
  title: { marginTop: 4, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  message: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  action: { minHeight: 44, marginTop: 8, paddingHorizontal: 16, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
