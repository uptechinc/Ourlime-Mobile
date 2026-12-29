import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ProjectActionSheetProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
};

/** A bottom sheet of actions. A swipe, a tap outside or Back closes it, as with every other project sheet. */
export default function ProjectActionSheet({ visible, title, subtitle, onClose, children }: ProjectActionSheetProps) {
  const { colors } = useAppTheme();
  return (
    <PickerSheet visible={visible} title={title} onClose={onClose}>
      {subtitle ? <Text numberOfLines={2} style={[styles.subtitle, { color: colors.mutedText }]}>{subtitle}</Text> : null}
      <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({ subtitle: { paddingHorizontal: 16, paddingBottom: 8, fontSize: 13, lineHeight: 18 } });
