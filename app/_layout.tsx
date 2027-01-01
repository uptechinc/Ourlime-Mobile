import '@/lib/shims/promiseFinally';
import '@/lib/shims/codegenNativeComponent';
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { LogBox, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useAuthGuard } from '@/lib/hooks/useAuthGuard';
import './globals.css';
import { NotificationProvider } from '@/lib/contexts/NotificationContext';
import { PageAccessProvider } from '@/lib/contexts/PageAccessContext';
import PageAccessOverlay from '@/components/pageAccess/PageAccessOverlay';
import PagePreviewNotice from '@/components/pageAccess/PagePreviewNotice';
import { AppDataProvider } from '@/lib/contexts/AppDataContext';
import { AppErrorBoundary } from '@/components/ui/AppErrorBoundary';
import { errorLogService } from '@/lib/services/ErrorLogService';
import { ThemeProvider, useAppTheme } from '@/lib/contexts/ThemeContext';
import AppPreloadCoordinator from '@/components/providers/AppPreloadCoordinator';
import { AppDrawerProvider } from '@/lib/contexts/AppDrawerContext';
import { CallProvider } from '@/lib/contexts/CallContext';
import GlobalCallOverlay from '@/components/calls/GlobalCallOverlay';
import GroupCallOverlay from '@/components/calls/GroupCallOverlay';
import InAppNotificationBanner from '@/components/ui/InAppNotificationBanner';
import AppToastHost from '@/components/ui/AppToastHost';
import { crashReportingService } from '@/lib/services/CrashReportingService';
import { memoryPressureService } from '@/lib/services/MemoryPressureService';
import { projectExportService } from '@/lib/services/ProjectExportService';
import NotificationNavigationCoordinator from '@/components/providers/NotificationNavigationCoordinator';
import RegionalAccessRestrictedModal from '@/components/ui/RegionalAccessRestrictedModal';
import BirthDatePromptModal from '@/components/safety/BirthDatePromptModal';
import AppUpdateRequiredModal from '@/components/ui/AppUpdateRequiredModal';
import AppUpdateSheet from '@/components/ui/AppUpdateSheet';
import { renderRootScreen } from '@/components/navigation/ResponsiveScreen';

export { RouteErrorBoundary as ErrorBoundary } from '@/components/ui/AppErrorBoundary';

errorLogService.install();
memoryPressureService.install();
// Removes project export folders kept after an Android share once they are stale (startup and every foreground).
projectExportService.installCacheCleanup();
void crashReportingService.initialize();
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

LogBox.ignoreLogs([
  'SafeAreaView has been deprecated',
  'SafeAreaView has been deprecated and will be removed in a future release',
  '@firebase/firestore',
  'WebChannelConnection',
  "RPC 'Listen' stream",
  'transport errored',
  'Cannot connect to Expo CLI',
  'expo-notifications: Android Push notifications',
]);

function AppRouteTree() {
  const { user, isInitializing } = useAuthGuard();
  const { colors } = useAppTheme();

  useEffect(() => {
    if (!isInitializing) void SplashScreen.hideAsync().catch(() => undefined);
  }, [isInitializing]);

  // The native splash stays up until auth resolves (preventAutoHideAsync above, hideAsync in the
  // effect), so this is never seen: a plain canvas avoids flashing a spinner or the wrong page.
  if (isInitializing) {
    return <View style={{ flex: 1, backgroundColor: colors.canvas }} />;
  }

  return (
    <AppDataProvider>
      <PageAccessProvider>
        <AppPreloadCoordinator />
        <CallProvider>
        <AppDrawerProvider>
        <NotificationProvider>
          <Stack
            screenLayout={renderRootScreen}
            screenOptions={{
              headerShown: false,
              animation: 'slide_from_right',
              gestureEnabled: true,
              gestureDirection: 'horizontal',
              contentStyle: { backgroundColor: colors.canvas },
            }}
          >
            <Stack.Screen name="index" options={{ animation: 'none' }} />
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="(auth)/login" options={{ animation: 'none' }} />
            <Stack.Screen name="(auth)/register" options={{ animation: 'slide_from_right' }} />
          </Stack>
          <NotificationNavigationCoordinator userId={user?.uid ?? null} />
          <PageAccessOverlay />
          <PagePreviewNotice />
          {/* Below the call between two people, which can ring during a group call. */}
          <GroupCallOverlay />
          <GlobalCallOverlay />
          <InAppNotificationBanner />
          <RegionalAccessRestrictedModal />
          {/* Members with no saved birth date have the under-18 limits until they add one (Directive OL-ENG-01). */}
          <BirthDatePromptModal />
          {/* Host for sonner-native toast() calls (repost / event / draft confirmations). */}
          <AppToastHost />
        </NotificationProvider>
        </AppDrawerProvider>
        </CallProvider>
      </PageAccessProvider>
    </AppDataProvider>
  );
}

export default function Layout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppErrorBoundary>
        <ThemeProvider>
          <AppRouteTree />
          {/* Blocks builds older than siteConfig/mobileApp.minimumVersion; runs before sign-in (registration too). */}
          <AppUpdateRequiredModal />
          {/* Update available / What's new (signals, download, install / restart); also before sign-in. */}
          <AppUpdateSheet />
        </ThemeProvider>
      </AppErrorBoundary>
    </GestureHandlerRootView>
  );
}
