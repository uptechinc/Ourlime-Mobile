import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { InviteRole } from '@/lib/hooks/useInvitePeople';
import { PROJECT_ROLE_COPY } from '@/lib/services/ProjectPermissionMatrix';

type RoleSheetProps<TRole extends InviteRole> = {
  visible: boolean;
  title: string;
  roles: readonly TRole[];
  value: TRole | null;
  onSelect: (role: TRole) => void;
  onClose: () => void;
};

/** Roles with what each may do. A tap chooses and closes. */
export default function RoleSheet<TRole extends InviteRole>({ visible, title, roles, value, onSelect, onClose }: RoleSheetProps<TRole>) {
  const { colors } = useAppTheme();
  return (
    <PickerSheet visible={visible} title={title} onClose={onClose}>
      <ScrollView accessibilityRole="radiogroup">
        {roles.map((role) => {
          const { label, description } = PROJECT_ROLE_COPY[role];
          return (
            <Pressable key={role} accessibilityRole="radio" accessibilityLabel={`${label}. ${description}`} accessibilityState={{ checked: role === value }} onPress={() => { onClose(); if (role !== value) onSelect(role); }} android_ripple={PROJECT_RIPPLE} style={styles.row}>
              <View style={styles.copy}>
                <Text style={{ color: colors.text, fontSize: 16, fontWeight: role === value ? '700' : '500' }}>{label}</Text>
                <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>{description}</Text>
              </View>
              {role === value ? <Check size={20} color={colors.accentText} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
});
