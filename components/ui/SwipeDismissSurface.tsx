import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSwipeDismiss } from '@/lib/hooks/useSwipeDismiss';
import { getSheetSideInset, SHEET_COLUMN } from '@/lib/helpers/responsiveLayout';
import ReadableColumn from './ReadableColumn';
import SwipeDismissHandle from './SwipeDismissHandle';

type SwipeDismissSurfaceProps = {
  visible: boolean;
  onDismiss: () => void;
  handleColor: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  accessibilityLabel?: string;
  /** Calls and media editors: content uses the whole screen on tablets instead of a centred column. */
  isFullBleed?: boolean;
};

export default function SwipeDismissSurface({
  visible,
  onDismiss,
  handleColor,
  children,
  style,
  disabled = false,
  accessibilityLabel,
  isFullBleed = false,
}: SwipeDismissSurfaceProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const swipeDismiss = useSwipeDismiss({ visible, onDismiss, disabled });
  const { flex, position, paddingTop } = StyleSheet.flatten(style) ?? {};
  const content = (
    <>
      <SwipeDismissHandle
        gesture={swipeDismiss.gesture}
        color={handleColor}
        animatedStyle={swipeDismiss.handleAnimatedStyle}
        accessibilityLabel={accessibilityLabel}
      />
      {children}
    </>
  );
  // A surface that fills the screen keeps its colour edge to edge and centres its content; a sheet is centred itself.
  // It also clears the notch here, above the drag handle, so the SafeAreaView inside leaves out the top edge.
  if (flex === 1) {
    return (
      <Animated.View style={[style, { paddingTop: paddingTop ?? insets.top }, swipeDismiss.animatedStyle]}>
        {isFullBleed ? content : <ReadableColumn backgroundColor="transparent">{content}</ReadableColumn>}
      </Animated.View>
    );
  }
  const sideInset = getSheetSideInset(width);
  const sheetStyle = position === 'absolute' ? [style, { left: sideInset, right: sideInset }] : [SHEET_COLUMN, style];
  return <Animated.View style={[sheetStyle, swipeDismiss.animatedStyle]}>{content}</Animated.View>;
}
