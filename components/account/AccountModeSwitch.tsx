import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import StudentLevelSheet from '@/components/account/StudentLevelSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ACCOUNT_MODE_LABELS, REGULAR_MINIMUM_AGE, type AccountMode } from '@/lib/helpers/accountMode';
import { useAccountMode } from '@/lib/hooks/useAccountMode';

type AccountModeSwitchProps = {
  /** Closes the menu or sheet this sits in before the birth date dialog opens. */
  onCloseMenu?: () => void;
};

const MODES: readonly AccountMode[] = ['student', 'regular'];

/** Student | Regular for the signed-in member's own account. Hidden for staff accounts that have no mode. */
export default function AccountModeSwitch({ onCloseMenu }: AccountModeSwitchProps) {
  const { colors } = useAppTheme();
  const { mode, switchingTo, isRegularLocked, studentLevel, isStudentLevelOpen, notice, openStudentLevel, closeStudentLevel, switchTo } = useAccountMode(onCloseMenu);
  if (!mode) return null;

  return (
    <View>
      <View accessibilityLabel="Account type" style={{ flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: colors.control }}>
        {MODES.map((option) => {
          const isActive = option === mode;
          const isLocked = option === 'regular' && isRegularLocked;
          const textColor = isActive ? colors.onAccent : colors.text;
          return (
            <TouchableOpacity
              key={option}
              accessibilityRole="button"
              accessibilityLabel={isLocked ? `Regular, available when you turn ${REGULAR_MINIMUM_AGE}` : ACCOUNT_MODE_LABELS[option]}
              accessibilityState={{ selected: isActive, disabled: isLocked || switchingTo !== null, busy: switchingTo === option }}
              disabled={isLocked || switchingTo !== null}
              onPress={() => void switchTo(option)}
              style={{ flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 11, backgroundColor: isActive ? '#047857' : 'transparent', opacity: isLocked ? 0.5 : 1 }}
            >
              {switchingTo === option
                ? <ActivityIndicator size="small" color={textColor} />
                : <Ionicons name={isLocked ? 'lock-closed' : option === 'student' ? 'school' : 'person'} size={15} color={textColor} />}
              <Text style={{ fontSize: 14, fontWeight: '700', color: textColor }}>{ACCOUNT_MODE_LABELS[option]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {isRegularLocked ? <Text style={{ marginTop: 6, fontSize: 12, color: colors.mutedText }}>Regular: available when you turn {REGULAR_MINIMUM_AGE}</Text> : null}
      {mode === 'student' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 12, color: colors.mutedText }}>Study level: {studentLevel || 'not set'}</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Change study level" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} disabled={switchingTo !== null} onPress={openStudentLevel}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.accentText }}>Change</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={{ marginTop: 6, fontSize: 12, fontWeight: '600', color: notice.kind === 'error' ? colors.destructiveText : colors.accentText }}>{notice.text}</Text>
      ) : null}
      <StudentLevelSheet
        visible={isStudentLevelOpen}
        isChange={mode === 'student'}
        currentLevel={mode === 'student' ? studentLevel : ''}
        isSaving={switchingTo !== null}
        onClose={closeStudentLevel}
        onConfirm={(level) => void switchTo('student', level)}
      />
    </View>
  );
}
