import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import AppToastHost from '@/components/ui/AppToastHost';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import SwipeDismissHandle from '@/components/ui/SwipeDismissHandle';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useSwipeDismiss } from '@/lib/hooks/useSwipeDismiss';
import { SHEET_COLUMN } from '@/lib/helpers/responsiveLayout';

type PickerSheetProps = {
  visible: boolean;
  title: string;
  /** Called however the sheet closes: Done, a swipe, a tap outside or Back. */
  onClose: () => void;
  /** A text button at the top right, such as "Done". It closes the sheet unless onAction is given. */
  actionLabel?: string;
  onAction?: () => void;
  isActionDisabled?: boolean;
  /** Four fifths of the screen, for a searchable list. Otherwise as tall as its content. */
  isTall?: boolean;
  /** While something is being saved: swiping does not close it (onClose decides for the rest). */
  isLocked?: boolean;
  children: ReactNode;
};

/** The bottom sheet every picker uses. Mount it inside the screen or sheet that opens it. */
export default function PickerSheet({ visible, title, onClose, actionLabel, onAction, isActionDisabled = false, isTall = false, isLocked = false, children }: PickerSheetProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const swipe = useSwipeDismiss({ visible, onDismiss: onClose, disabled: isLocked });
  if (!visible) return null;
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardSafeView style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.modalScrim }}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={`Close ${title}`} />
          <Animated.View accessibilityViewIsModal style={[styles.sheet, { height: isTall ? '80%' : undefined, backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: Math.max(16, insets.bottom + 8) }, swipe.animatedStyle]}>
            <SwipeDismissHandle gesture={swipe.gesture} color={colors.border} animatedStyle={swipe.handleAnimatedStyle} />
            <View style={styles.header}>
              <Text accessibilityRole="header" numberOfLines={1} style={[styles.title, { color: colors.text }]}>{title}</Text>
              {actionLabel ? (
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: isActionDisabled }} disabled={isActionDisabled} onPress={onAction ?? onClose} android_ripple={PROJECT_RIPPLE} style={[styles.action, { opacity: isActionDisabled ? 0.5 : 1 }]}>
                  <Text style={{ color: colors.accentText, fontSize: 16, fontWeight: '700' }}>{actionLabel}</Text>
                </Pressable>
              ) : null}
            </View>
            {children}
          </Animated.View>
        </KeyboardSafeView>
        <AppToastHost isInSheet />
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { maxHeight: '88%', flexShrink: 1, ...SHEET_COLUMN, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: StyleSheet.hairlineWidth },
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8 },
  title: { flex: 1, fontSize: 17, fontWeight: '800' },
  action: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
});
