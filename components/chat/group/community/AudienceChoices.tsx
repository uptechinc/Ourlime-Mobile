import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { everyoneNow } from '@/lib/messaging/groupChatText';

type AudienceChoicesProps = {
  communityTitle: string;
  /** Left out until it is known. */
  memberCount?: number;
  isForEveryone: boolean;
  isDisabled: boolean;
  onChange: (isForEveryone: boolean) => void;
};

/** Who a new group starts with. Unlike a PickerRow, the line under each choice is never cut off. */
export default function AudienceChoices({ communityTitle, memberCount, isForEveryone, isDisabled, onChange }: AudienceChoicesProps) {
  const { colors } = useAppTheme();
  const choices = [
    { value: true, label: `Everyone in ${communityTitle}`, detail: everyoneNow(memberCount) },
    { value: false, label: 'Only people I pick', detail: 'Nobody else is added' },
  ];
  return (
    <View accessibilityRole="radiogroup">
      {choices.map(({ value, label, detail }) => {
        const isSelected = value === isForEveryone;
        return (
          <Pressable
            key={label} accessibilityRole="radio" accessibilityLabel={`${label}, ${detail}`} accessibilityState={{ checked: isSelected, disabled: isDisabled }}
            disabled={isDisabled} onPress={() => onChange(value)} android_ripple={{ color: colors.control }} style={[styles.choice, { opacity: isDisabled ? 0.5 : 1 }]}
          >
            <View style={styles.copy}>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: isSelected ? '700' : '500' }}>{label}</Text>
              <Text style={{ color: colors.secondaryText, fontSize: 14, lineHeight: 20 }}>{detail}</Text>
            </View>
            {isSelected ? <Check size={20} color={colors.accentText} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  choice: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  copy: { flex: 1, minWidth: 0 },
});
