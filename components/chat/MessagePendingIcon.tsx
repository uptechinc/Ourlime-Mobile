import { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

type MessagePendingIconProps = {
  color: string;
  size?: number;
};

/**
 * Shown on your own message while it is still being saved, where the tick goes once it is sent (like WhatsApp's
 * pending mark). A thin outlined clock face drawn in SVG; its long hand turns slowly, and stays still when the
 * phone asks for reduced motion.
 */
export default function MessagePendingIcon({ color, size = 14 }: MessagePendingIconProps) {
  const reduceMotion = useReducedMotion();
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      rotation.value = 0;
      return;
    }
    rotation.value = withRepeat(withTiming(360, { duration: 1600, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(rotation);
  }, [reduceMotion, rotation]);

  const handStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value}deg` }] }));

  return (
    <View style={{ width: size, height: size }} accessible accessibilityLabel="Sending">
      <Svg width={size} height={size} viewBox="0 0 14 14">
        <Circle cx={7} cy={7} r={5.6} stroke={color} strokeWidth={1.3} fill="none" />
        {/* Short hand at 9 o'clock; the long hand below turns around the centre. */}
        <Line x1={7} y1={7} x2={4.9} y2={7} stroke={color} strokeWidth={1.3} strokeLinecap="round" />
      </Svg>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: size, height: size }, handStyle]}>
        <Svg width={size} height={size} viewBox="0 0 14 14">
          <Line x1={7} y1={7} x2={7} y2={3.4} stroke={color} strokeWidth={1.3} strokeLinecap="round" />
        </Svg>
      </Animated.View>
    </View>
  );
}
