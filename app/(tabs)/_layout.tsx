import { useEffect } from "react";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Image, Platform } from "react-native";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthService } from '@/lib/services/AuthService';
import { ConversationResourceService } from '@/lib/services/ConversationResourceService';
import { useUnreadChatCount } from '@/lib/hooks/useUnreadChatCount';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import PlayfulTabIcon from '@/components/navigation/PlayfulTabIcon';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { renderTabScreen } from '@/components/navigation/ResponsiveScreen';

const authService = AuthService.getInstance();
const conversationResourceService = ConversationResourceService.getInstance();

const TabLayout = () => {
  const { colors } = useAppTheme();
  const { getDecision, loading: accessLoading } = usePageAccess();
  // A tab whose page this account can't open is removed from the bar, not just covered by the overlay.
  const tabHref = (route: string): null | undefined => (!accessLoading && !getDecision(route).canRead ? null : undefined);
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, Platform.OS === 'android' ? 12 : 20);
  const tabBarHeight = 56 + bottomInset;

  const currentUserId = authService.getCurrentUser()?.uid;
  // Chats with something new, 1:1 and community, the same number as the Chat screen's Unread filter: archived and muted
  // chats don't count, except a muted community chat where someone mentioned this person.
  const unreadChatCount = useUnreadChatCount(currentUserId ?? '');

  useEffect(() => {
    const unsub = authService.subscribeToVerifiedAuthState((user) => {
      if (!user) {
        conversationResourceService.stopRealtime();
        return;
      }
      conversationResourceService.startRealtime(user.uid);
      void conversationResourceService.hydrate(user.uid).then(() => conversationResourceService.refresh(user.uid));
    });
    return () => unsub();
  }, []);

  return (
    <Tabs
      backBehavior="initialRoute"
      screenLayout={renderTabScreen}
      screenListeners={{
        tabPress: () => {
          void interactionFeedbackService.play('selection');
        },
      }}
      screenOptions={{
        headerShown: false,
        lazy: true,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.mutedText,
        tabBarStyle: {
          backgroundColor: colors.navigation,
          borderTopWidth: 1,
          borderTopColor: colors.navigationBorder,
          height: tabBarHeight,
          paddingBottom: bottomInset,
          paddingTop: 6,
          elevation: 8,
          shadowColor: "#000000",
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
        },
        // The bar has a fixed height: larger letters lost their bottoms. The icons and spoken names stay.
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          marginTop: 2,
        },
        tabBarIconStyle: {
          marginTop: 0,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Feeds",
          tabBarIcon: ({ color, size, focused }) => (
            <PlayfulTabIcon focused={focused}>
            <Ionicons
              name={focused ? "grid" : "grid-outline"}
              size={focused ? 23 : 21}
              color={color}
            />
            </PlayfulTabIcon>
          ),
        }}
      />

      <Tabs.Screen
        name="Discover"
        options={{
          href: tabHref('/discover'),
          title: "Discover",
          tabBarIcon: ({ color, size, focused }) => (
            <PlayfulTabIcon focused={focused}>
            <Ionicons
              name={focused ? "compass" : "compass-outline"}
              size={focused ? 24 : 22}
              color={color}
            />
            </PlayfulTabIcon>
          ),
        }}
      />

      <Tabs.Screen
        name="Limes"
        options={{
          href: tabHref('/limes'),
          title: "Limes",
          tabBarStyle: {
            backgroundColor: colors.navigation,
            borderTopWidth: 1,
            borderTopColor: colors.navigationBorder,
            height: tabBarHeight,
            paddingBottom: bottomInset,
            paddingTop: 6,
            elevation: 10,
          },
          tabBarActiveTintColor: colors.accent,
          tabBarInactiveTintColor: colors.mutedText,
          tabBarIcon: ({ focused }) => (
            <PlayfulTabIcon focused={focused}>
            <Image
              source={require('@/assets/transparentLogo.png')}
              style={{
                width: focused ? 30 : 26,
                height: focused ? 30 : 26,
                resizeMode: 'contain',
              }}
            />
            </PlayfulTabIcon>
          ),
        }}
      />

      <Tabs.Screen
        name="Chat"
        options={{
          href: tabHref('/chat'),
          title: "Chat",
          tabBarBadge: unreadChatCount > 0 ? (unreadChatCount > 99 ? '99+' : unreadChatCount) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.accent,
            color: colors.onAccent,
            fontSize: 10,
            fontWeight: '700',
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            lineHeight: 18,
          },
          tabBarIcon: ({ color, size, focused }) => (
            <PlayfulTabIcon focused={focused}>
            <Image
              source={require('@/assets/messengerTransparent.png')}
              style={{ width: focused ? 28 : 24, height: focused ? 28 : 24, resizeMode: 'contain', opacity: focused ? 1 : 0.85 }}
            />
            </PlayfulTabIcon>
          ),
        }}
      />

      <Tabs.Screen
        name="Profile"
        options={{
          href: tabHref('/profile'),
          title: "Profile",
          tabBarIcon: ({ color, size, focused }) => (
            <PlayfulTabIcon focused={focused}>
            <Ionicons
              name={focused ? "person" : "person-outline"}
              size={focused ? 24 : 22}
              color={color}
            />
            </PlayfulTabIcon>
          ),
        }}
      />

      {/* Hide Search from bottom tabs layout, accessible via router */}
      <Tabs.Screen
        name="Search"
        options={{
          href: null,
        }}
      />
    </Tabs>
  );
};

export default TabLayout;
