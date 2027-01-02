import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

/** The bar above the business chats: Back, then what the screen is about. */
export default function BusinessChatHeader({ children }: { children: ReactNode }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  return (
    <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={8} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/Chat'))} style={styles.back}>
        <ChevronLeft size={28} color={colors.text} />
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 8, borderBottomWidth: 1 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
