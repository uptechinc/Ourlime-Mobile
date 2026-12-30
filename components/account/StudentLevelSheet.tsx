import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { STUDENT_LEVELS } from '@/lib/helpers/accountMode';

type StudentLevelSheetProps = {
  visible: boolean;
  isSaving: boolean;
  onClose: () => void;
  onConfirm: (studentLevel: string) => void;
};

/** Asked once, the first time an account becomes a Student. */
export default function StudentLevelSheet({ visible, isSaving, onClose, onConfirm }: StudentLevelSheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [level, setLevel] = useState('');
  const handleClose = (): void => { if (!isSaving) onClose(); };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={handleClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.modalScrim }}>
        <Pressable accessibilityLabel="Close" onPress={handleClose} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
        <View style={{ maxHeight: '85%', backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: Math.max(insets.bottom, 12) + 12 }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>Set up your Student side</Text>
          <Text style={{ fontSize: 13, lineHeight: 19, color: colors.mutedText, marginTop: 4, marginBottom: 10 }}>
            You keep the same login, profile, friends and chats. You can switch back at any time. What level are you currently in?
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
            accessibilityState={{ disabled: !level || isSaving, busy: isSaving }}
            disabled={!level || isSaving}
            onPress={() => onConfirm(level)}
            style={{ minHeight: 48, marginTop: 12, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, opacity: level ? 1 : 0.5 }}
          >
            {isSaving ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontSize: 15, fontWeight: '800' }}>Switch to Student</Text>}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}
