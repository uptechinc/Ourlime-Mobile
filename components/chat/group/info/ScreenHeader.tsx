import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ScreenHeaderProps = {
  /** Text, or something to draw in its place. */
  title: string | ReactNode;
  trailing?: ReactNode;
};

/** Back, title and an optional action. The screen's SafeAreaView keeps it below the status bar. */
export default function ScreenHeader({ title, trailing }: ScreenHeaderProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const goBack = (): void => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/Chat');
  };
  return (
    <View style={[styles.header, { borderBottomColor: colors.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.icon}><ArrowLeft size={24} color={colors.icon} /></Pressable>
      {typeof title === 'string' ? <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 17, fontWeight: '800' }}>{title}</Text> : title}
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
