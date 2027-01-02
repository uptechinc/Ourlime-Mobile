import { useState } from 'react';
import { Pressable, Text, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AccountModeSwitch from '@/components/account/AccountModeSwitch';
import AccountTypeTag from '@/components/account/AccountTypeTag';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ACCOUNT_MODE_LABELS, readAccountMode } from '@/lib/helpers/accountMode';
import { SHEET_COLUMN } from '@/lib/helpers/responsiveLayout';

/** The tag on the member's own profile; tapping it opens the Student/Regular switch. */
export default function AccountModePicker() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { profile } = usePageAccess();
  const [visible, setVisible] = useState(false);
  const mode = profile ? readAccountMode(profile.accountType) : null;
  if (!mode) return null;
  const handleClose = (): void => setVisible(false);

  return (
    <>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Account type: ${ACCOUNT_MODE_LABELS[mode]}. Change`} hitSlop={8} onPress={() => setVisible(true)} style={{ marginTop: 7 }}>
        <AccountTypeTag mode={mode} hasMenu />
      </TouchableOpacity>
      <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={handleClose}>
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.modalScrim }}>
          <Pressable accessibilityLabel="Close" onPress={handleClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
          <View style={{ backgroundColor: colors.surface, ...SHEET_COLUMN, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 16 }}>
            <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>Account type</Text>
            <Text style={{ fontSize: 13, lineHeight: 19, color: colors.mutedText, marginTop: 4, marginBottom: 12 }}>
              Same login, profile, friends and chats. Switch whenever you like.
            </Text>
            <AccountModeSwitch onCloseMenu={handleClose} />
          </View>
        </View>
      </Modal>
    </>
  );
}
