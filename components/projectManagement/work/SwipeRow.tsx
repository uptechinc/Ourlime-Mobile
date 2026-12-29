import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

export type SwipeAction = { label: string; color: string; icon: ReactNode; onSwipe: () => void };
type SwipeRowProps = {
  isEnabled: boolean;
  /** Shown and run when the row is dragged to the right. */
  onRight: SwipeAction;
  onLeft: SwipeAction;
  children: ReactNode;
};
type Side = 'right' | 'left';

/** The colour behind a row that is dragged to its left. */
export const RESCHEDULE_BLUE = '#1d4ed8';
/** Sideways movement before the row follows the finger, so scrolling never drags it. */
const DRAG_START = 24;
/** How far the row must be when it is let go. */
const TRIGGER = 64;
const WIDEST = 96;
const RETURN_MS = 160;

/**
 * A list row that can be dragged to either side. It keeps no animation of its own until a drag starts: an animated
 * swipe component in every row of a recycling list made the app stop when groups folded or changed.
 */
export default function SwipeRow({ isEnabled, onRight, onLeft, children }: SwipeRowProps) {
  const [offset] = useState(() => new Animated.Value(0));
  const [side, setSide] = useState<Side | null>(null);
  const actions = useRef({ right: onRight, left: onLeft });
  actions.current = { right: onRight, left: onLeft };

  const pan = useMemo(() => {
    const movedBy = (translation: number): number => {
      const moved = translation > 0 ? Math.max(0, translation - DRAG_START) : Math.min(0, translation + DRAG_START);
      return Math.max(-WIDEST, Math.min(WIDEST, moved));
    };
    return Gesture.Pan()
      .runOnJS(true)
      .enabled(isEnabled)
      .activeOffsetX([-DRAG_START, DRAG_START])
      .failOffsetY([-12, 12])
      .onUpdate((event) => {
        const moved = movedBy(event.translationX);
        if (moved !== 0) setSide(moved > 0 ? 'right' : 'left');
        offset.setValue(moved);
      })
      .onFinalize((event, isDone) => {
        const moved = isDone ? movedBy(event.translationX) : 0;
        Animated.timing(offset, { toValue: 0, duration: RETURN_MS, useNativeDriver: false }).start(() => setSide(null));
        if (Math.abs(moved) >= TRIGGER) actions.current[moved > 0 ? 'right' : 'left'].onSwipe();
      });
  }, [isEnabled, offset]);

  const shown = side === 'right' ? onRight : side === 'left' ? onLeft : null;
  return (
    <GestureDetector gesture={pan}>
      <View collapsable={false}>
        {shown ? (
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.behind, { backgroundColor: shown.color, alignItems: side === 'right' ? 'flex-start' : 'flex-end' }]}>
            <View style={styles.action}>
              {shown.icon}
              <Text style={styles.label}>{shown.label}</Text>
            </View>
          </View>
        ) : null}
        <Animated.View style={{ transform: [{ translateX: offset }] }}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  behind: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'center', borderRadius: 14, overflow: 'hidden' },
  action: { width: WIDEST, alignItems: 'center', gap: 4 },
  label: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
});
