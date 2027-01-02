import { useState, useCallback, useEffect } from 'react';
import type { ComponentProps } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { authService } from '@/lib/services/AuthService';
import ProfileHeader from '@/components/profile/ProfileHeader';
import IdentityVerificationModal from '@/components/jobs/IdentityVerificationModal';
import TimelineTab from '@/components/profile/TimelineTab';
import LimesTab from '@/components/profile/LimesTab';
import ProfileRepostsTab from '@/components/profile/ProfileRepostsTab';
import AboutTab from '@/components/profile/AboutTab';
import GalleryTab from '@/components/profile/GalleryTab';
import FriendsTab from '@/components/profile/FriendsTab';
import AdminTab from '@/components/profile/AdminTab';
import EditProfileModal from '@/components/profile/EditProfileModal';
import ProfileCustomizationSheet from '@/components/profile/ProfileCustomizationSheet';
import ProfileThemeBackdrop, { themedContentCard } from '@/components/profile/ProfileThemeBackdrop';
import { getProfileThemePreset } from '@/lib/profile/profileThemes';
import ProfileSkeleton from '@/components/profile/ProfileSkeleton';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useProfileResource } from '@/lib/hooks/useProfileResource';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { useAppDrawer } from '@/lib/contexts/AppDrawerContext';
import { useProfileHeaderDetails } from '@/lib/hooks/useProfileHeaderDetails';
import type { RelationshipHubSection } from '@/lib/types/relationshipHub';

type ProfileTab = 'timeline' | 'limes' | 'reposts' | 'friends' | 'about' | 'gallery' | 'admin';

export default function ProfileScreen() {
  const router = useRouter();
  const { isDark, colors } = useAppTheme();
  const { open: openDrawer, state: drawerState } = useAppDrawer();
  // Wait for Firebase to restore the auth session before reading uid.
  // getCurrentUser() can return null on first render even when the user is
  // logged in, because Firebase Auth restores state asynchronously.
  const [currentUserId, setCurrentUserId] = useState<string>(
    authService.getVerifiedCurrentUser()?.uid ?? ''
  );

  useEffect(() => {
    const unsub = authService.subscribeToVerifiedAuthState((user) => {
      setCurrentUserId(user?.uid ?? '');
    });
    return () => unsub();
  }, []);

  const { resource, refresh } = useProfileResource({ kind: 'own', userId: currentUserId });
  const profile = resource.data?.profile ?? null;
  const { premiumTrialExpiresAt } = usePageAccess();
  const isLoading = !currentUserId || (resource.data === null && (resource.status === 'idle' || resource.status === 'hydrating'));
  const refreshing = resource.status === 'refreshing';
  const [activeTab, setActiveTab] = useState<ProfileTab>('timeline');
  // Website stat links open /profile/friends on the matching list (friends, following, followers).
  const [friendsSection, setFriendsSection] = useState<RelationshipHubSection>('friends');
  const [friendsOpenCount, setFriendsOpenCount] = useState(0);
  const [editModalOpen, setEditModalOpen] = useState(false);
  // Website "Profile Customization": choose which uploaded image is used where.
  const [customizeOpen, setCustomizeOpen] = useState(false);
  // Website profile menu "Verify Account": start or check identity verification from your own profile.
  const [verificationOpen, setVerificationOpen] = useState(false);
  const stats = resource.data?.stats ?? { posts: 0, friends: 0, followers: 0, following: 0 };
  const error = resource.error?.message ?? null;

  const [tabRefreshKey, setTabRefreshKey] = useState(0);
  const headerDetails = useProfileHeaderDetails(profile?.uid, tabRefreshKey);
  const openFriendsSection = useCallback((section: RelationshipHubSection) => {
    setFriendsSection(section);
    setFriendsOpenCount((count) => count + 1);
    setActiveTab('friends');
  }, []);

  const onRefresh = useCallback(() => {
    setTabRefreshKey((prev) => prev + 1);
    void refresh();
  }, [refresh]);

  const isAdmin = profile?.accountType === 'admin' || profile?.role === 'admin' || profile?.isAdmin === true;

  const tabs: { key: ProfileTab; label: string; icon: ComponentProps<typeof Ionicons>['name'] }[] = [
    { key: 'timeline', label: 'Posts', icon: 'newspaper-outline' },
    { key: 'limes', label: 'Limes', icon: 'videocam-outline' },
    { key: 'reposts', label: 'Reposts', icon: 'repeat-outline' },
    { key: 'friends', label: 'Friends', icon: 'people-outline' },
    { key: 'about', label: 'About', icon: 'information-circle-outline' },
    { key: 'gallery', label: 'Gallery', icon: 'images-outline' },
  ];
  if (isAdmin) tabs.push({ key: 'admin', label: 'Admin', icon: 'shield-checkmark-outline' });

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />

      {/* ── Top Header Bar ── */}
      <View style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: colors.surface,
      }}>
        <TouchableOpacity hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} onPress={openDrawer} style={{ padding: 6 }}>
          <Ionicons name="menu-outline" size={26} color={colors.icon} />
        </TouchableOpacity>
        <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>Profile</Text>
        <TouchableOpacity onPress={() => router.push('/settings' as Href)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Settings" style={{ padding: 6 }}>
          <Ionicons name="settings-outline" size={22} color={colors.icon} />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <ProfileSkeleton />
      ) : profile ? (
        // KeyboardSafeView shrinks the page above the keyboard so inline inputs (Friends search) stay visible.
        <KeyboardSafeView style={{ flex: 1 }}>
        <ProfileThemeBackdrop theme={profile.profileTheme} />
        <ScrollView
          scrollEnabled={drawerState === 'closed'}
          style={{ flex: 1, backgroundColor: getProfileThemePreset(profile.profileTheme) ? 'transparent' : colors.canvas }}
          contentContainerStyle={{ paddingBottom: 100 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#10b981"
              colors={['#10b981']}
            />
          }
        >
          {/* ── Profile Header Card ── */}
          <ProfileHeader
            profile={profile}
            postsCount={stats.posts}
            friendsCount={stats.friends}
            followingCount={stats.following}
            followersCount={stats.followers}
            socialLinks={headerDetails.socialLinks}
            onEditProfile={() => setEditModalOpen(true)}
            onCustomize={() => setCustomizeOpen(true)}
            onFriendsPress={() => openFriendsSection('friends')}
            onFollowingPress={() => openFriendsSection('following')}
            onFollowersPress={() => openFriendsSection('followers')}
          />
          {premiumTrialExpiresAt !== null && (
            <Text style={{ color: colors.successText, backgroundColor: colors.successSurface, margin: 16, padding: 12, borderRadius: 12, fontWeight: '700' }}>
              Premium trial · Ends {new Date(premiumTrialExpiresAt).toLocaleDateString()}
            </Text>
          )}
          {profile.identityVerificationStatus !== 'verified' && profile.verificationStatus !== 'verified' ? (
            <TouchableOpacity
              onPress={() => setVerificationOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={profile.verificationStatus === 'pending' ? 'Verification pending, view status' : 'Verify your account'}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, backgroundColor: colors.successSurface }}
            >
              <Ionicons name="shield-checkmark-outline" size={20} color={colors.successText} />
              <Text style={{ flex: 1, color: colors.successText, fontSize: 14, fontWeight: '700' }}>
                {profile.verificationStatus === 'pending' ? 'Verification pending · View status' : 'Verify your account'}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.successText} />
            </TouchableOpacity>
          ) : null}
          <IdentityVerificationModal
            isOpen={verificationOpen}
            onClose={() => setVerificationOpen(false)}
            verificationStatus={profile.verificationStatus}
            message={['pending', 'rejected', 'expired'].includes(profile.verificationStatus ?? '') ? undefined : 'Verify your identity to post, apply for jobs, create listings and take part fully on Ourlime.'}
          />
          {error ? <TouchableOpacity onPress={() => void refresh()} style={{ marginHorizontal: 16, marginTop: 10, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, backgroundColor: colors.warningSurface }}><Text style={{ color: colors.warningText, textAlign: 'center', fontSize: 12, fontWeight: '700' }}>Showing saved profile · Tap to retry</Text></TouchableOpacity> : null}
          <EditProfileModal
            visible={editModalOpen}
            profile={profile}
            onClose={() => setEditModalOpen(false)}
            onProfileUpdated={() => void refresh()}
          />
          <ProfileCustomizationSheet
            visible={customizeOpen}
            userId={profile.uid}
            profileTheme={profile.profileTheme}
            displayName={`${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || profile.userName}
            onClose={() => setCustomizeOpen(false)}
            onSaved={() => void refresh()}
          />

          {/* ── Tab Selector Row ── */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}
          >
            {tabs.map((t) => {
              const isActive = activeTab === t.key;
              return (
                <TouchableOpacity
                  key={t.key}
                  onPress={() => setActiveTab(t.key)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 16,
                    paddingVertical: 8,
                    borderRadius: 20,
                    backgroundColor: isActive ? '#10b981' : colors.control,
                    gap: 6,
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={t.icon}
                    size={16}
                    color={isActive ? '#ffffff' : colors.icon}
                  />
                  <Text style={{
                    fontSize: 13,
                    fontWeight: isActive ? '800' : '600',
                    color: isActive ? '#ffffff' : colors.mutedText,
                  }}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* ── Active Tab Content ── (on a card when a profile background is set, so its text never sits on the theme) */}
          <View style={getProfileThemePreset(profile.profileTheme) ? themedContentCard(colors.canvas) : undefined}>
          {activeTab === 'timeline' && <TimelineTab userId={profile.uid} />}
          {activeTab === 'limes' && <LimesTab userId={profile.uid} refreshKey={tabRefreshKey} />}
          {activeTab === 'reposts' && <ProfileRepostsTab userId={profile.uid} refreshKey={tabRefreshKey} />}
          {activeTab === 'friends' && <FriendsTab key={`friends-${friendsOpenCount}`} userId={profile.uid} initialSection={friendsSection} />}
          {activeTab === 'about' && <AboutTab key={`about-${tabRefreshKey}`} profile={profile} isOwnProfile onEditBasicInfo={() => setEditModalOpen(true)} />}
          {activeTab === 'gallery' && <GalleryTab userId={profile.uid} refreshKey={tabRefreshKey} />}
          {activeTab === 'admin' && <AdminTab profile={profile} />}
          </View>
          <CopyrightFooter />
        </ScrollView>
        </KeyboardSafeView>
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 }}>
          <Text style={{ fontSize: 16, color: colors.mutedText, fontWeight: '600', textAlign: 'center' }}>{error || 'Could not load profile'}</Text>
        </View>
      )}
    </SafeAreaView>
  );
}
