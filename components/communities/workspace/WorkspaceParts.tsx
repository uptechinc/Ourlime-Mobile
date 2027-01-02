import { useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import CustomModal from '@/components/ui/CustomModal';

/** Building blocks shared by the Community workspace tabs (same card look as the Learning and Projects workspaces). */

export function WorkspaceCard({ title, description, action, children }: { title: string; description?: string; action?: ReactNode; children: ReactNode }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ margin: 16, gap: 12, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 19 }}>{title}</Text>
        {description ? <Text style={{ color: colors.mutedText, lineHeight: 19 }}>{description}</Text> : null}
      </View>
      {action ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{action}</View> : null}
      {children}
    </View>
  );
}

type WorkspaceButtonProps = { label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; accessibilityLabel?: string };

export function WorkspaceButton({ label, onPress, variant = 'secondary', disabled, accessibilityLabel }: WorkspaceButtonProps) {
  const { colors } = useAppTheme();
  const background = variant === 'primary' ? colors.accent : variant === 'danger' ? colors.destructiveSurface : colors.control;
  const foreground = variant === 'primary' ? colors.onAccent : variant === 'danger' ? colors.destructiveText : colors.secondaryText;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
      style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 14, backgroundColor: background, opacity: disabled ? 0.55 : 1 }}>
      <Text style={{ color: foreground, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

export function WorkspaceStatus({ isLoading, error, onRetry, empty }: { isLoading: boolean; error: string | null; onRetry?: () => void; empty?: string | null }) {
  const { colors } = useAppTheme();
  if (isLoading) return <ActivityIndicator accessibilityLabel="Loading" color={colors.accent} style={{ paddingVertical: 16 }} />;
  if (error) {
    return (
      <View style={{ gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.destructiveSurface }}>
        <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
        {onRetry ? <WorkspaceButton label="Try again" onPress={onRetry} /> : null}
      </View>
    );
  }
  if (empty) return <Text style={{ paddingVertical: 20, textAlign: 'center', color: colors.mutedText }}>{empty}</Text>;
  return null;
}

export function WorkspaceItem({ children, onPress, accessibilityLabel }: { children: ReactNode; onPress?: () => void; accessibilityLabel?: string }) {
  const { colors } = useAppTheme();
  const style = { gap: 6, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 } as const;
  if (onPress) return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={style}>{children}</Pressable>;
  return <View style={style}>{children}</View>;
}

export function WorkspaceBadge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'green' | 'amber' | 'red' }) {
  const { colors } = useAppTheme();
  const palette = {
    neutral: { background: colors.control, text: colors.secondaryText },
    green: { background: colors.successSurface, text: colors.successText },
    amber: { background: colors.warningSurface, text: colors.warningText },
    red: { background: colors.destructiveSurface, text: colors.destructiveText },
  }[tone];
  return <View style={{ alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, backgroundColor: palette.background }}><Text style={{ color: palette.text, fontSize: 12, fontWeight: '800' }}>{label}</Text></View>;
}

type WorkspaceInputProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  multiline?: boolean;
  maxLength?: number;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences';
};

export function WorkspaceInput({ label, value, onChangeText, multiline, maxLength, placeholder, keyboardType, autoCapitalize }: WorkspaceInputProps) {
  const { colors } = useAppTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} multiline={multiline} maxLength={maxLength} placeholder={placeholder} placeholderTextColor={colors.mutedText}
        keyboardType={keyboardType} autoCapitalize={autoCapitalize} accessibilityLabel={label} textAlignVertical={multiline ? 'top' : 'center'}
        style={{ minHeight: multiline ? 96 : 44, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: multiline ? 10 : 0, color: colors.text, backgroundColor: colors.input }} />
    </View>
  );
}

export function WorkspaceToggle({ label, description, value, onValueChange }: { label: string; description?: string; value: boolean; onValueChange: (value: boolean) => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text>
        {description ? <Text style={{ marginTop: 2, color: colors.mutedText, fontSize: 12 }}>{description}</Text> : null}
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onValueChange} trackColor={{ true: colors.accent, false: colors.mutedText }} ios_backgroundColor={colors.mutedText} thumbColor="#ffffff" />
    </View>
  );
}

/** A row of chips for picking one value (the app's stand-in for a select). */
export function WorkspaceChoice<TValue extends string>({ label, value, options, onChange }: { label?: string; value: TValue; options: { value: TValue; label: string }[]; onChange: (value: TValue) => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityRole="radiogroup">
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => onChange(option.value)}
              style={{ minHeight: 38, justifyContent: 'center', borderRadius: 999, paddingHorizontal: 12, backgroundColor: selected ? colors.selectedControl : colors.control }}>
              <Text style={{ color: selected ? colors.selectedText : colors.secondaryText, fontWeight: '800' }}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Chips that are each on or off, for choosing which kinds a list shows. */
export function WorkspaceFilterChips<TValue extends string>({ label, values, options, onToggle }: { label: string; values: readonly TValue[]; options: { value: TValue; label: string }[]; onToggle: (value: TValue) => void }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }} accessibilityLabel={label}>
      {options.map((option) => {
        const checked = values.includes(option.value);
        return (
          <Pressable key={option.value} accessibilityRole="checkbox" accessibilityLabel={option.label} accessibilityState={{ checked }} onPress={() => onToggle(option.value)}
            style={{ minHeight: 40, justifyContent: 'center', borderRadius: 999, paddingHorizontal: 12, backgroundColor: checked ? colors.selectedControl : colors.control }}>
            <Text style={{ color: checked ? colors.selectedText : colors.secondaryText, fontWeight: '800' }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type WorkspaceSheetProps = {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  primaryLabel?: string;
  onPrimary?: () => void;
  primaryDisabled?: boolean;
  isWorking?: boolean;
  error?: string | null;
};

/** A full-height sheet for composing (notices, discussions, forms…). The header stays above the keyboard. */
export function WorkspaceSheet({ visible, title, onClose, children, primaryLabel, onPrimary, primaryDisabled, isWorking, error }: WorkspaceSheetProps) {
  const { colors } = useAppTheme();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!isWorking) onClose(); }}>
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.canvas }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.navigation }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" disabled={isWorking} onPress={onClose} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <X size={22} color={colors.icon} />
          </Pressable>
          <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 17, fontWeight: '900' }}>{title}</Text>
          {primaryLabel && onPrimary ? (
            <Pressable accessibilityRole="button" disabled={primaryDisabled || isWorking} onPress={onPrimary}
              style={{ minHeight: 40, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 14, backgroundColor: colors.accent, opacity: primaryDisabled || isWorking ? 0.55 : 1 }}>
              {isWorking ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontWeight: '900' }}>{primaryLabel}</Text>}
            </Pressable>
          ) : null}
        </View>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 48 }}>
            {error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text> : null}
            {children}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

type PendingConfirm = { title: string; message: string; confirmText: string; doneTitle: string; doneMessage: string; onConfirm: () => Promise<boolean> };

/** Three-stage confirmation (confirm → working → done) with the app's CustomModal. */
export function useWorkspaceConfirm() {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const [stage, setStage] = useState<'confirm' | 'working' | 'done'>('confirm');
  const close = () => { setPending(null); setStage('confirm'); };
  const modal = pending ? (
    <CustomModal
      visible
      type={stage === 'done' ? 'success' : 'danger'}
      title={stage === 'done' ? pending.doneTitle : pending.title}
      message={stage === 'done' ? pending.doneMessage : stage === 'working' ? 'Please wait…' : pending.message}
      confirmText={stage === 'done' ? 'Close' : pending.confirmText}
      cancelText={stage === 'done' ? undefined : 'Cancel'}
      isLoading={stage === 'working'}
      onConfirm={() => {
        if (stage === 'done') { close(); return; }
        setStage('working');
        void pending.onConfirm().then((ok) => { if (ok) setStage('done'); else close(); });
      }}
      onCancel={close}
      onClose={() => { if (stage !== 'working') close(); }}
    />
  ) : null;
  return { confirm: (next: PendingConfirm) => { setStage('confirm'); setPending(next); }, modal };
}

export function formatWorkspaceDate(value: string | null, withTime = false): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, withTime
    ? { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }
    : { month: 'short', day: 'numeric', year: 'numeric' });
}
