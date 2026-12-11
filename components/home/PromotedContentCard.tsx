import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Briefcase, CalendarDays, ChevronRight, Sparkles, Users, type LucideIcon } from 'lucide-react-native';
import CachedImage from '@/components/ui/CachedImage';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { homeSuggestionsService, type HomeSuggestion, type HomeSuggestionKind } from '@/lib/services/HomeSuggestionsService';

type KindStyle = { label: string; icon: LucideIcon; light: [string, string]; dark: [string, string] };

// [tile background, icon colour] per kind, light and dark.
const KIND_STYLES: Record<HomeSuggestionKind, KindStyle> = {
  community: { label: 'COMMUNITY', icon: Users, light: ['#ecfdf5', '#059669'], dark: ['#053b31', '#6ee7b7'] },
  event: { label: 'EVENT', icon: CalendarDays, light: ['#f0f9ff', '#0284c7'], dark: ['#0c2a40', '#7dd3fc'] },
  job: { label: 'JOB', icon: Briefcase, light: ['#fffbeb', '#b45309'], dark: ['#3b2f10', '#fcd34d'] },
};

/** "Sat, 14 Dec, 7:00 pm", or "Sat, 14 Dec" when the event has a day but no time (kept as YYYY-MM-DD). */
const formatEventStart = (startsAt: string): string => {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startsAt);
  if (day) return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return new Date(startsAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

function SuggestionRow({ suggestion, onPress }: { suggestion: HomeSuggestion; onPress: () => void }) {
  const { colors, isDark } = useAppTheme();
  const [imageFailed, setImageFailed] = useState(false);
  const style = KIND_STYLES[suggestion.kind];
  const [tileBackground, iconColor] = isDark ? style.dark : style.light;
  const Icon = style.icon;
  const detail = suggestion.kind === 'event' && suggestion.startsAt ? `${formatEventStart(suggestion.startsAt)} · ${suggestion.detail}` : suggestion.detail;

  return (
    <TouchableOpacity
      activeOpacity={0.7}
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${style.label.toLowerCase()}: ${suggestion.title}. ${detail}${suggestion.reason ? `. ${suggestion.reason}` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}
    >
      <View style={{ width: 48, height: 48, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: tileBackground }}>
        {suggestion.image && !imageFailed ? (
          <CachedImage uri={suggestion.image} style={{ width: 48, height: 48 }} contentFit="cover" onError={() => setImageFailed(true)} accessibilityLabel="" />
        ) : (
          <Icon size={20} color={iconColor} />
        )}
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={{ fontSize: 10, fontWeight: '600', letterSpacing: 0.6, color: colors.mutedText }}>{style.label}</Text>
        <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{suggestion.title}</Text>
        <Text numberOfLines={1} style={{ fontSize: 12, color: colors.mutedText }}>{detail}</Text>
        {suggestion.reason ? <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: colors.accentText }}>{suggestion.reason}</Text> : null}
      </View>
      <ChevronRight size={16} color={colors.mutedText} />
    </TouchableOpacity>
  );
}

/**
 * "Suggested for you" on Home: Communities, events and jobs picked for this member, each with why.
 * Not paid placement; "Sponsored" is reserved for real ads in the feed.
 */
export default function PromotedContentCard() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [items, setItems] = useState<HomeSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const suggestions = await homeSuggestionsService.load(6);
      if (!cancelled) {
        setItems(suggestions);
        setIsLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  const handleOpen = (item: HomeSuggestion): void => {
    if (item.kind === 'job') router.push({ pathname: '/jobs/[id]', params: { id: item.id } });
    else if (item.kind === 'event') router.push({ pathname: '/events/[id]', params: { id: item.id } });
    else router.push({ pathname: '/communities/[id]', params: { id: item.id } });
  };

  // Nothing to suggest: leave the feed uncluttered.
  if (!isLoading && items.length === 0) return null;

  return (
    <View style={{ marginBottom: 14, borderRadius: 24, padding: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
        <Sparkles size={20} color={colors.accent} />
        <Text accessibilityRole="header" style={{ marginLeft: 8, fontSize: 16, fontWeight: '700', color: colors.text }}>Suggested for you</Text>
      </View>
      {isLoading ? (
        <View style={{ gap: 12, paddingVertical: 8 }}>
          {[0, 1, 2].map((row) => (
            <View key={row} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Skeleton width={48} height={48} borderRadius={16} />
              <View style={{ flex: 1, gap: 6 }}>
                <Skeleton width="70%" height={12} />
                <Skeleton width="45%" height={10} />
              </View>
            </View>
          ))}
        </View>
      ) : (
        items.map((item) => <SuggestionRow key={`${item.kind}-${item.id}`} suggestion={item} onPress={() => handleOpen(item)} />)
      )}
    </View>
  );
}
