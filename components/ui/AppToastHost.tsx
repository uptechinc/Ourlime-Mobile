import { useEffect } from 'react';
import { Platform } from 'react-native';
import { usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Toaster } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { screenToastService } from '@/lib/services/ScreenToastService';

const TOAST_VISIBLE_MS = 3000;
/** The message box of a chat, which a message must not cover. */
const MESSAGE_BOX_HEIGHT = 76;
const isConversation = (pathname: string): boolean => /^\/(chat|communities\/chat)\/[^/]+$/.test(pathname);

type AppToastHostProps = {
  /**
   * Inside a bottom sheet: a sheet is a window of its own, above the app's messages. Mount it inside a
   * GestureHandlerRootView that also holds the sheet's content. A root of its own would cover the sheet and take
   * every tap, because on Android that view does not know pointerEvents.
   */
  isInSheet?: boolean;
};

/** App-wide toast host (sonner-native): sits just above the tab bar, hides after 3 s, swipe down to dismiss. */
const AppToastHost = ({ isInSheet = false }: AppToastHostProps) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();
  const pathname = usePathname();
  // Screen-scoped toasts (e.g. "Repost removed") don't follow the user to another screen.
  useEffect(() => {
    if (!isInSheet) screenToastService.dismissAll();
  }, [isInSheet, pathname]);
  // Mirrors the tab bar height in app/(tabs)/_layout.tsx so toasts never cover it.
  const tabBarHeight = 56 + Math.max(insets.bottom, Platform.OS === 'android' ? 12 : 20);
  const keyboardHeight = useKeyboardHeight();
  // Android gives the height above the navigation bar, not above the edge of the screen.
  const aboveKeyboard = Platform.OS === 'android' ? insets.bottom + keyboardHeight : Math.max(insets.bottom, keyboardHeight);
  const aboveMessageBox = aboveKeyboard + MESSAGE_BOX_HEIGHT + 12;
  // On iOS the app's own messages already show above every sheet; a second host would show each one twice.
  if (isInSheet && Platform.OS === 'ios') return null;
  return (
    <Toaster
      position="bottom-center"
      offset={isInSheet ? Math.max(16, aboveKeyboard + 8) : isConversation(pathname) ? aboveMessageBox : tabBarHeight + 12}
      duration={TOAST_VISIBLE_MS}
      // "up" means away from the middle: down for a message at the bottom. With "left", one that was only touched stayed for good.
      swipeToDismissDirection="up"
      theme={isDark ? 'dark' : 'light'}
      visibleToasts={3}
      toastOptions={{
        style: {
          backgroundColor: colors.elevated,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 16,
        },
        titleStyle: { color: colors.text, fontWeight: '700' },
        descriptionStyle: { color: colors.mutedText },
        success: { borderColor: '#10b981' },
        error: { borderColor: '#c64d53' },
      }}
    />
  );
};

export default AppToastHost;
