import { Pressable, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useNeedsAttention } from '@/lib/hooks/useNeedsAttention';
import { needsAttentionDetail, needsAttentionRoute } from '@/lib/helpers/needsAttentionLinks';

type HomeNeedsAttentionProps = { userId: string };

/**
 * "Needs attention" on the Home feed: up to three next actions per product (eHub, eLearning, eProjects), each opening the
 * screen that settles it. Hidden when there is nothing to do or the summary could not be read.
 */
export default function HomeNeedsAttention({ userId }: HomeNeedsAttentionProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const state = useNeedsAttention(userId);
  const container = { marginHorizontal: 16, marginBottom: 16, padding: 14, gap: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.successBorder, backgroundColor: colors.successSurface } as const;

  if (state.status === 'loading') {
    return <View style={container} accessibilityLabel="Checking what needs your attention" accessibilityState={{ busy: true }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Needs attention</Text>
      <Skeleton width={80} height={12} />
      <Skeleton height={40} />
      <Skeleton height={40} />
    </View>;
  }
  if (!state.sections.length) return null;

  return <View style={container}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>Needs attention</Text>
    {state.sections.map((section) => <View key={section.product} style={{ gap: 2 }}>
      <Text accessibilityRole="header" style={{ color: colors.accentText, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 }}>{section.label}</Text>
      {section.items.map((item) => {
        const detail = needsAttentionDetail(item);
        return <Pressable key={item.id} accessibilityRole="link" accessibilityLabel={`${section.label}: ${item.title}. ${detail}`}
          onPress={() => router.push(needsAttentionRoute(item.target) as Href)}
          style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 4, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{item.title}</Text>
            <Text style={{ color: colors.secondaryText }}>{detail}</Text>
          </View>
          <ArrowRight size={16} color={colors.accentText} />
        </Pressable>;
      })}
    </View>)}
  </View>;
}
