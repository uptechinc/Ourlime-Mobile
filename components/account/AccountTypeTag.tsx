import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ACCOUNT_MODE_LABELS, type AccountMode } from '@/lib/helpers/accountMode';

type AccountTypeTagProps = {
  mode: AccountMode;
  /** Adds a small arrow when the tag opens the switch. */
  hasMenu?: boolean;
};

const TAG_COLORS = {
  student: { light: { background: '#eff6ff', text: '#1d4ed8' }, dark: { background: '#172554', text: '#bfdbfe' } },
  regular: { light: { background: '#ecfdf5', text: '#047857' }, dark: { background: '#022c22', text: '#a7f3d0' } },
} as const;

/** "Student" or "Regular". Says which mode is in use, not that anything was verified. */
export default function AccountTypeTag({ mode, hasMenu = false }: AccountTypeTagProps) {
  const { isDark } = useAppTheme();
  const tagColors = TAG_COLORS[mode][isDark ? 'dark' : 'light'];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: tagColors.background }}>
      <Ionicons name={mode === 'student' ? 'school' : 'person'} size={11} color={tagColors.text} />
      <Text style={{ fontSize: 12, fontWeight: '700', color: tagColors.text }}>{ACCOUNT_MODE_LABELS[mode]}</Text>
      {hasMenu ? <Ionicons name="chevron-down" size={12} color={tagColors.text} /> : null}
    </View>
  );
}
