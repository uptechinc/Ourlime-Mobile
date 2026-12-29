import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type FormSheetProps = {
  title: string;
  actionLabel: string;
  isActionDisabled: boolean;
  /** While saving the sheet stays open: closing it would hide whether it worked. */
  isSaving: boolean;
  savingLabel: string;
  errorMessage: string | null;
  /** Four fifths of the screen; pass false for a form with only a few fields. */
  isTall?: boolean;
  onAction: () => void;
  onClose: () => void;
  children: ReactNode;
};

/** A sheet with fields, one action at the top, and its error above the fields. */
export default function FormSheet({ title, actionLabel, isActionDisabled, isSaving, savingLabel, errorMessage, isTall = true, onAction, onClose, children }: FormSheetProps) {
  const { colors } = useAppTheme();
  return (
    <PickerSheet visible title={title} onClose={() => { if (!isSaving) onClose(); }} actionLabel={isSaving ? undefined : actionLabel} onAction={onAction} isActionDisabled={isActionDisabled} isTall={isTall} isLocked={isSaving}>
      <ScrollView keyboardShouldPersistTaps="handled" style={isTall ? undefined : styles.short} contentContainerStyle={styles.content}>
        {isSaving ? (
          <View accessible accessibilityLiveRegion="polite" accessibilityLabel={savingLabel} style={styles.saving}>
            <ActivityIndicator color={colors.accent} />
            <Text style={{ color: colors.mutedText, fontSize: 14 }}>{savingLabel}</Text>
          </View>
        ) : null}
        {errorMessage ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructiveText }]}>{errorMessage}</Text> : null}
        {children}
      </ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 24 },
  short: { flexGrow: 0, flexShrink: 1 },
  saving: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  error: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 14, lineHeight: 20 },
});
