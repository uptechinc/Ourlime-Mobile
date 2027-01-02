import { useMemo, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { FieldMessage } from '@/components/eLearning/instructor/InstructorForm';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { normalizeCertificateCode, VERIFICATION_CODE_PATTERN } from '@/lib/services/LearningDepthRules';

type CertificateCodeFormProps = { onCheck: (code: string) => void };

/** Check any Ourlime certificate by its code (web: the certificate page's code box). A pasted certificate link works too. */
export default function CertificateCodeForm({ onCheck }: CertificateCodeFormProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleCheck = () => {
    const code = normalizeCertificateCode(value);
    if (!VERIFICATION_CODE_PATTERN.test(code)) { setError('Check the code. It looks like OLC-ABCD-EFGH-JKMN.'); return; }
    setError(null);
    onCheck(code);
  };

  return (
    <View style={styles.form}>
      <TextInput
        accessibilityLabel="Certificate code"
        value={value}
        onChangeText={(next) => { setValue(next); setError(null); }}
        onSubmitEditing={handleCheck}
        autoCapitalize="characters"
        autoCorrect={false}
        returnKeyType="search"
        placeholder="OLC-ABCD-EFGH-JKMN"
        placeholderTextColor={colors.mutedText}
        style={styles.input}
      />
      <ELearningButton label="Check certificate" variant="secondary" isDisabled={!value.trim()} onPress={handleCheck} />
      <FieldMessage error={error ?? undefined} />
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  form: { alignSelf: 'stretch', width: '100%', maxWidth: 480, gap: 8 },
  input: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, color: colors.text, backgroundColor: colors.surface, fontSize: 15 },
});
