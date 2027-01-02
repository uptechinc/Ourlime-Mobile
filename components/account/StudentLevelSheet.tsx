import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { STUDENT_LEVELS } from '@/lib/helpers/accountMode';
import { SHEET_COLUMN } from '@/lib/helpers/responsiveLayout';

type StudentLevelSheetProps = {
  visible: boolean;
  /** The member is already a Student and only changes the level. */
  isChange: boolean;
  currentLevel: string;
  isSaving: boolean;
  onClose: () => void;
  onConfirm: (studentLevel: string) => void;
};

/** Asked the first time an account becomes a Student, and opened again to change the level. */
export default function StudentLevelSheet({ visible, isChange, currentLevel, isSaving, onClose, onConfirm }: StudentLevelSheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [level, setLevel] = useState('');
  const canSave = Boolean(level) && !(isChange && level === currentLevel);

  // Start from the saved level each time it opens. Older accounts can hold a level that is no longer offered.
  useEffect(() => {
    if (visible) setLevel(STUDENT_LEVELS.includes(currentLevel) ? currentLevel : '');
  }, [currentLevel, visible]);
  const handleClose = (): void => { if (!isSaving) onClose(); };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={handleClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.modalScrim }}>
        <Pressable accessibilityLabel="Close" onPress={handleClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        <View style={{ maxHeight: '85%', backgroundColor: colors.surface, ...SHEET_COLUMN, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 12 }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>{isChange ? 'Change your study level' : 'Set up your Student side'}</Text>
          <Text style={{ fontSize: 13, lineHeight: 19, color: colors.mutedText, marginTop: 4, marginBottom: 10 }}>
            {isChange ? 'Choose the level you are in now.' : 'You keep the same login, profile, friends and chats. You can switch back at any time. What level are you currently in?'}
          </Text>
          <ScrollView style={{ flexGrow: 0 }}>
            {STUDENT_LEVELS.map((option) => {
              const isCurrent = option === level;
              return (
                <TouchableOpacity
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: isCurrent, disabled: isSaving }}
                  disabled={isSaving}
                  onPress={() => setLevel(option)}
                  style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: 10, borderRadius: 12, backgroundColor: isCurrent ? colors.control : 'transparent' }}
                >
                  <Text style={{ flex: 1, fontSize: 15, fontWeight: isCurrent ? '800' : '600', color: colors.text }}>{option}</Text>
                  {isCurrent ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave || isSaving, busy: isSaving }}
            disabled={!canSave || isSaving}
            onPress={() => onConfirm(level)}
            style={{ minHeight: 48, marginTop: 12, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, opacity: canSave ? 1 : 0.5 }}
          >
            {isSaving ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontSize: 15, fontWeight: '800' }}>{isChange ? 'Save' : 'Switch to Student'}</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
