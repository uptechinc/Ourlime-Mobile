import { Pressable, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type NeedsAttentionProps = { items: readonly { id: string; title: string; detail: string; href: Href }[] };

export function NeedsAttention({ items }: NeedsAttentionProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  if (!items.length) return null;
  return <View style={{ padding: 14, gap: 7, borderRadius: 16, borderWidth: 1, borderColor: colors.successBorder, backgroundColor: colors.successSurface }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Needs attention</Text>
    {items.slice(0, 3).map((item) => <Pressable key={item.id} accessibilityRole="link" accessibilityLabel={`${item.title}. ${item.detail}`}
      onPress={() => router.push(item.href)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 4 }}>
      <View style={{ flex: 1 }}><Text style={{ color: colors.text, fontWeight: '700' }}>{item.title}</Text>
        <Text style={{ color: colors.secondaryText }}>{item.detail}</Text></View>
      <ArrowRight size={16} color={colors.accentText} />
    </Pressable>)}
  </View>;
}
