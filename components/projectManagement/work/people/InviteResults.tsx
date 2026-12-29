import { StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { AtSign, Mail } from 'lucide-react-native';
import { ProjectButton, ProjectPill } from '@/components/projectManagement/ProjectUiParts';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { InviteResult } from '@/lib/hooks/useInvitePeople';
import { projectInviteTargetRules } from '@/lib/services/ProjectInviteTargetRules';

type InviteResultsProps = { results: InviteResult[]; onInviteMore: () => void; onClose: () => void };

/** What happened to each person, with the reason when it did not work. */
export default function InviteResults({ results, onInviteMore, onClose }: InviteResultsProps) {
  const { colors } = useAppTheme();
  const hasFailed = results.some((result) => result.outcome.status === 'failed');
  // People it did not work for come first.
  const ordered = [...results].sort((first, second) => Number(second.outcome.status === 'failed') - Number(first.outcome.status === 'failed'));
  return (
    <PickerSheet visible title={hasFailed ? 'Not everyone was invited' : 'All set'} onClose={onClose} isTall>
      <View style={styles.list}>
        <FlashList
          data={ordered}
          keyExtractor={(result) => result.target}
          renderItem={({ item }) => {
            const { label, tone } = projectInviteTargetRules.outcomeText(item.outcome);
            return (
              <View accessible accessibilityLabel={[item.name, label, item.outcome.reason].filter(Boolean).join(', ')} style={styles.row}>
                <View style={styles.leading}>{item.userId ? <UserAvatar userId={item.userId} profileImage={item.avatar} firstName={item.name} size={32} /> : item.name.startsWith('@') ? <AtSign size={20} color={colors.icon} /> : <Mail size={20} color={colors.icon} />}</View>
                <View style={styles.copy}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '500' }}>{item.name}</Text>
                  {item.outcome.reason ? <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>{item.outcome.reason}</Text> : null}
                </View>
                <View><ProjectPill label={label} tone={tone} /></View>
              </View>
            );
          }}
        />
      </View>
      <View style={styles.footer}>
        <ProjectButton label={hasFailed ? 'Try those again' : 'Invite more'} variant="secondary" onPress={onInviteMore} style={styles.button} />
        <ProjectButton label="Done" onPress={onClose} style={styles.button} />
      </View>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  leading: { width: 32, alignItems: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  footer: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  button: { flex: 1 },
});
