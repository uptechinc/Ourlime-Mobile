import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Icon from 'react-native-vector-icons/Feather';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';

type SwipeToReplyProps = {
    /** Left out where replying is not possible; the message then stays put. */
    onReply?: () => void;
    children: ReactNode;
};

/** Sideways movement before the message follows the finger, so scrolling never drags it. */
const DRAG_START = 24;
const TRIGGER = 48;
const WIDEST = 72;
const RETURN_MS = 160;

/** Drag a message to the right to answer it. "Reply" in the message's menu does the same. */
export default function SwipeToReply({ onReply, children }: SwipeToReplyProps) {
    const { colors } = useAppTheme();
    const [offset] = useState(() => new Animated.Value(0));
    const onReplyRef = useRef(onReply);
    useEffect(() => { onReplyRef.current = onReply; }, [onReply]);
    const isEnabled = onReply !== undefined;

    // React Native's own animation, like SwipeRow: an animated swipe component in every row of a long list stopped the app.
    const pan = useMemo(() => {
        const movedBy = (translation: number): number => Math.max(0, Math.min(WIDEST, translation - DRAG_START));
        return Gesture.Pan()
            .runOnJS(true)
            .enabled(isEnabled)
            .activeOffsetX(DRAG_START)
            .failOffsetX(-12)
            .failOffsetY([-12, 12])
            .onUpdate((event) => offset.setValue(movedBy(event.translationX)))
            .onFinalize((event, isDone) => {
                const moved = isDone ? movedBy(event.translationX) : 0;
                Animated.timing(offset, { toValue: 0, duration: RETURN_MS, useNativeDriver: false }).start();
                if (moved < TRIGGER) return;
                void interactionFeedbackService.play('selection');
                onReplyRef.current?.();
            });
    }, [isEnabled, offset]);

    return (
        <GestureDetector gesture={pan}>
            <View collapsable={false}>
                <Animated.View
                    pointerEvents="none"
                    importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden
                    style={[styles.mark, { opacity: offset.interpolate({ inputRange: [0, TRIGGER], outputRange: [0, 1], extrapolate: 'clamp' }) }]}
                >
                    <View style={[styles.circle, { backgroundColor: colors.control }]}><Icon name="corner-up-left" size={18} color={colors.accentText} /></View>
                </Animated.View>
                <Animated.View style={{ transform: [{ translateX: offset }] }}>{children}</Animated.View>
            </View>
        </GestureDetector>
    );
}

const styles = StyleSheet.create({
    mark: { position: 'absolute', top: 0, bottom: 0, left: 8, justifyContent: 'center' },
    circle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});
