import { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import {
  floatingElementsFor,
  getProfileThemePreset,
  type FloatingElement,
  type FloatingShape,
  type ProfileTheme,
  type ProfileThemePreset,
} from '@/lib/profile/profileThemes';

const ELEMENT_COUNT = 6;

/**
 * The card profile tab content sits on when a background is set: the theme shows around it, and the content's text
 * (styled for the plain canvas) never sits on the theme itself.
 */
export function themedContentCard(canvas: string): ViewStyle {
  return { backgroundColor: canvas, marginHorizontal: 12, marginTop: 12, borderRadius: 16, overflow: 'hidden', minHeight: 240 };
}

/** Stops for LinearGradient, which needs at least two colours. */
export function presetGradientColors(preset: ProfileThemePreset): readonly [string, string, ...string[]] {
  const [first, second, ...rest] = preset.stops;
  if (!first) return ['#ffffff', '#ffffff'];
  return second ? [first, second, ...rest] : [first, first];
}

export function FloatingShapeSvg({ shape, size }: { shape: FloatingShape; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {shape.parts.map((part, index) => (
        <Path
          key={`${shape.id}-${index}`}
          d={part.d}
          fill={part.fill ?? 'none'}
          stroke={part.stroke}
          strokeWidth={part.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}

function DriftingElement({ element, still }: { element: FloatingElement; still: boolean }) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (still) {
      cancelAnimation(progress);
      progress.value = 0;
      return;
    }
    progress.value = withDelay(
      element.delay * 1000,
      withRepeat(withTiming(1, { duration: element.duration * 1000, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
    return () => cancelAnimation(progress);
  }, [element.delay, element.duration, progress, still]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: progress.value * 18 },
      { translateY: progress.value * -36 },
      { rotate: `${element.rotate + progress.value * 40}deg` },
    ],
  }));

  return (
    <Animated.View style={[{ position: 'absolute', left: `${element.left}%`, top: `${element.top}%`, opacity: element.opacity }, animatedStyle]}>
      <FloatingShapeSvg shape={element.shape} size={element.size} />
    </Animated.View>
  );
}

/** The drifting elements of a preset: decorative, never touchable, hidden from screen readers, still under reduced motion. */
export function FloatingElementsLayer({ preset, count = ELEMENT_COUNT }: { preset: ProfileThemePreset; count?: number }) {
  const reduceMotion = useReducedMotion();
  const elements = floatingElementsFor(preset, count);
  if (!elements.length) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {elements.map((element) => <DriftingElement key={element.key} element={element} still={reduceMotion} />)}
    </View>
  );
}

/**
 * The member's profile background, drawn behind the profile scroll view (absolute fill). Renders nothing for the
 * default theme. Cards on top keep their own surface colours; text straight on the background uses preset.text.
 */
export default function ProfileThemeBackdrop({ theme }: { theme: ProfileTheme | null | undefined }) {
  const preset = getProfileThemePreset(theme);
  if (!preset) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="profile-theme-backdrop">
      <LinearGradient colors={presetGradientColors(preset)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      {theme?.effects ? <FloatingElementsLayer preset={preset} /> : null}
    </View>
  );
}
