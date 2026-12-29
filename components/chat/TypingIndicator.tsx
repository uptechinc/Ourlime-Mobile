import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import UserAvatar from '@/components/ui/UserAvatar';
import { describeTyping } from '@/lib/messaging/typingText';

const DOT_SIZE = 7;
const DOT_RISE = 5;
const RISE_MS = 280;
/** Each dot starts a little after the previous one, so they move as a wave. */
const STAGGER_MS = 150;
/** One rise and fall, plus a rest so the three dots read as one wave before it repeats. */
const WAVE_MS = RISE_MS * 2 + STAGGER_MS * 2;

type TypingDotProps = {
  index: number;
  color: string;
};

function TypingDot({ index, color }: TypingDotProps) {
  const offset = useSharedValue(0);

  // Each wave is a short finite animation started from a JS timer. An endless withRepeat keeps running after the view
  // unmounts on RN 0.86 and floods the UI thread with errors (the cause of earlier freezes).
  useEffect(() => {
    const rise = (): void => {
      offset.value = withDelay(
        index * STAGGER_MS,
        withSequence(withTiming(-DOT_RISE, { duration: RISE_MS }), withTiming(0, { duration: RISE_MS })),
      );
    };
    rise();
    const timer = setInterval(rise, WAVE_MS);
    return () => {
      clearInterval(timer);
      cancelAnimation(offset);
    };
  }, [index, offset]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.value }],
    opacity: 0.55 + (Math.abs(offset.value) / DOT_RISE) * 0.45,
  }));

  return (
    <Animated.View
      style={[{ width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2, backgroundColor: color }, animatedStyle]}
    />
  );
}

export type TypingPerson = { userId: string; firstName: string; profileImage?: string | null };

type TypingIndicatorProps = {
  /** Everyone typing now; nothing shows when empty. */
  people: readonly TypingPerson[];
  /** Community chats: says who, even when it is one person. */
  showNames?: boolean;
};

const MAX_AVATARS = 3;

/** The "typing…" bubble: three dots rising and falling in a wave (like WhatsApp), with the photos of who is typing. */
export default function TypingIndicator({ people, showNames = false }: TypingIndicatorProps) {
  const { colors } = useAppTheme();
  if (people.length === 0) return null;
  const description = describeTyping(people.map((person) => person.firstName));

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(150)}
      accessibilityRole="text"
      accessibilityLabel={description}
      style={{ flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 12, marginBottom: 6, marginTop: 2 }}
    >
      <View style={{ flexDirection: 'row', marginRight: 6, marginBottom: 2 }}>
        {people.slice(0, MAX_AVATARS).map((person, index) => (
          <View key={person.userId} style={index > 0 ? { marginLeft: -10 } : undefined}>
            <UserAvatar userId={person.userId} profileImage={person.profileImage ?? undefined} firstName={person.firstName} size={26} />
          </View>
        ))}
      </View>
      <View style={{ flexShrink: 1 }}>
        {showNames || people.length > 1 ? (
          <Text numberOfLines={1} style={{ fontSize: 12, color: colors.mutedText, marginLeft: 4, marginBottom: 4 }}>{description}</Text>
        ) : null}
        <View
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            height: 36,
            paddingHorizontal: 14,
            borderRadius: 18,
            borderBottomLeftRadius: 6,
            backgroundColor: colors.elevated,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          {[0, 1, 2].map((index) => (
            <TypingDot key={index} index={index} color={colors.mutedText} />
          ))}
        </View>
      </View>
    </Animated.View>
  );
}
