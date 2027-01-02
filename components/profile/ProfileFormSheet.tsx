import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import ReadableColumn from '@/components/ui/ReadableColumn';
import Modal from '@/components/ui/SafeAreaModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ProfileFormSheetProps = {
  visible: boolean;
  title: string;
  submitLabel: string;
  /** Says what is wrong with the form, or an empty string when it can be saved. */
  validate: () => string;
  /** Saves the form. Throws when it cannot be saved. */
  onSubmit: () => Promise<void>;
  /** Shown when saving fails. */
  failureMessage: string;
  onClose: () => void;
  children: ReactNode;
};

/** Full-screen form of the profile: a title, the fields, the error and the save button. */
export default function ProfileFormSheet({ visible, title, submitLabel, validate, onSubmit, failureMessage, onClose, children }: ProfileFormSheetProps) {
  const { colors } = useAppTheme();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible) setError('');
  }, [visible]);

  const handleSubmit = async (): Promise<void> => {
    if (saving) return;
    const problem = validate();
    setError(problem);
    if (problem) return;
    setSaving(true);
    try {
      await onSubmit();
      onClose();
    } catch (submitError: unknown) {
      console.error('[ProfileFormSheet.handleSubmit] Error:', submitError);
      setError(failureMessage);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => { if (!saving) onClose(); }}><ReadableColumn>
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.canvas }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
          <TouchableOpacity onPress={onClose} disabled={saving} accessibilityRole="button" accessibilityLabel="Close" style={{ padding: 6 }}><X size={22} color={colors.text} /></TouchableOpacity>
          <Text accessibilityRole="header" style={{ flex: 1, textAlign: 'center', color: colors.text, fontSize: 17, fontWeight: '900' }}>{title}</Text>
          <View style={{ width: 34 }} />
        </View>
        <KeyboardSafeView style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {children}
            {error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.destructiveText, fontWeight: '700' }}>{error}</Text> : null}
            <TouchableOpacity onPress={() => void handleSubmit()} disabled={saving} accessibilityRole="button" accessibilityLabel={submitLabel} accessibilityState={{ busy: saving, disabled: saving }} style={{ minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, opacity: saving ? 0.6 : 1 }}>
              {saving ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontWeight: '900' }}>{submitLabel}</Text>}
            </TouchableOpacity>
          </ScrollView>
        </KeyboardSafeView>
      </SafeAreaView>
    </ReadableColumn></Modal>
  );
}

/** Label of a field or group in the form. */
export function FormLabel({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  return <Text style={{ color: colors.secondaryText, fontWeight: '700', fontSize: 13, marginBottom: 6 }}>{children}</Text>;
}

/** One labelled text field of the form. */
export function FormField({ label, style, ...input }: TextInputProps & { label: string }) {
  const { colors } = useAppTheme();
  return (
    <View>
      <FormLabel>{label}</FormLabel>
      <TextInput {...input} accessibilityLabel={label} placeholderTextColor={colors.mutedText} style={[{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.input, color: colors.text, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15 }, style]} />
    </View>
  );
}
