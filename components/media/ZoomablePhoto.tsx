import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import CachedImage from '@/components/ui/CachedImage';

type ZoomablePhotoProps = {
  uri: string;
  width: number;
  height: number;
  accessibilityLabel: string;
};

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.min(Math.max(value, min), max);
}

/**
 * One photo in the full-screen viewer: double tap to zoom in where you tapped (double tap again to zoom out),
 * pinch to zoom, and drag to look around while zoomed. At normal size, drags are left to the pager so swiping
 * between photos still works.
 */
export default function ZoomablePhoto({ uri, width, height, accessibilityLabel }: ZoomablePhotoProps) {
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const clampTranslation = (nextScale: number) => {
    'worklet';
    const maxX = (width * (nextScale - 1)) / 2;
    const maxY = (height * (nextScale - 1)) / 2;
    translateX.value = clamp(translateX.value, -maxX, maxX);
    translateY.value = clamp(translateY.value, -maxY, maxY);
  };

  const reset = () => {
    'worklet';
    scale.value = withTiming(1);
    translateX.value = withTiming(0);
    translateY.value = withTiming(0);
    savedScale.value = 1;
    savedX.value = 0;
    savedY.value = 0;
  };

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd((event) => {
      if (scale.value > 1.01) {
        reset();
        return;
      }
      // Keep the tapped point under the finger after zooming in.
      const maxX = (width * (DOUBLE_TAP_SCALE - 1)) / 2;
      const maxY = (height * (DOUBLE_TAP_SCALE - 1)) / 2;
      const nextX = clamp((width / 2 - event.x) * (DOUBLE_TAP_SCALE - 1), -maxX, maxX);
      const nextY = clamp((height / 2 - event.y) * (DOUBLE_TAP_SCALE - 1), -maxY, maxY);
      scale.value = withTiming(DOUBLE_TAP_SCALE);
      translateX.value = withTiming(nextX);
      translateY.value = withTiming(nextY);
      savedScale.value = DOUBLE_TAP_SCALE;
      savedX.value = nextX;
      savedY.value = nextY;
    });

  const pinch = Gesture.Pinch()
    .onUpdate((event) => {
      scale.value = clamp(savedScale.value * event.scale, 1, MAX_SCALE);
      clampTranslation(scale.value);
    })
    .onEnd(() => {
      if (scale.value <= 1.01) {
        reset();
        return;
      }
      savedScale.value = scale.value;
      savedX.value = translateX.value;
      savedY.value = translateY.value;
    });

  const pan = Gesture.Pan()
    .manualActivation(true)
    .onTouchesMove((_event, manager) => {
      // Only take over the drag while zoomed in; at normal size the pager swipes between photos.
      if (scale.value > 1.01) manager.activate();
      else manager.fail();
    })
    .onUpdate((event) => {
      translateX.value = savedX.value + event.translationX;
      translateY.value = savedY.value + event.translationY;
      clampTranslation(scale.value);
    })
    .onEnd(() => {
      savedX.value = translateX.value;
      savedY.value = translateY.value;
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
      <Animated.View
        style={[{ width, height, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="Double tap to zoom"
      >
        <Animated.View style={[{ width, height }, animatedStyle]}>
          <CachedImage uri={uri} contentFit="contain" style={{ width, height }} />
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}
