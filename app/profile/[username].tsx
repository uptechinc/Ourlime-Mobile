import { useState, useEffect, useCallback, useRef } from 'react';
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
import { useLocalSearchParams, useRouter } from 'expo-router';
import UserAvatar from '@/components/ui/UserAvatar';
import { AuthService, type UserProfile } from '@/lib/services/AuthService';
import { discoverResourceService } from '@/lib/services/DiscoverResourceService';
import type { PublicProfileResult } from '@/lib/services/ProfileService';
import { RelationshipService } from '@/lib/services/RelationshipService';
import { ModerationService } from '@/lib/services/ModerationService';
import { DeepLinkService } from '@/lib/services/DeepLinkService';
import CustomModal, { type CustomModalType } from '@/components/ui/CustomModal';
import TimelineTab from '@/components/profile/TimelineTab';
import LimesTab from '@/components/profile/LimesTab';
import ProfileRepostsTab from '@/components/profile/ProfileRepostsTab';
import AboutTab from '@/components/profile/AboutTab';
import GalleryTab from '@/components/profile/GalleryTab';
import { ProfileConnectionsList, ProfileFriendsList } from '@/components/profile/ProfilePeople';
import ProfileSkeleton from '@/components/profile/ProfileSkeleton';
import { DeletedPostCardsSkeleton } from '@/components/profile/ProfileTabSkeletons';
import { useProfileResource } from '@/lib/hooks/useProfileResource';
import { profileResourceService } from '@/lib/services/ProfileResourceService';
import { relationshipResourceService } from '@/lib/services/RelationshipResourceService';
import { relationshipRequestResourceService } from '@/lib/services/RelationshipRequestResourceService';
import { conversationResourceService } from '@/lib/services/ConversationResourceService';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { presenceService, ACTIVITY_STATUS_COLORS, ACTIVITY_STATUS_LABELS, type PresenceState } from '@/lib/services/PresenceService';
import { adminAccessService } from '@/lib/services/AdminAccessService';
import { adminContentService } from '@/lib/services/AdminContentService';
import type { UserDeletedPostRecord } from '@/lib/types/adminContent';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import ShareContentSheet from '@/components/sharing/ShareContentSheet';
import ReportPostModal from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/ReportPostModal';
import ProfileImageViewer from '@/components/profile/ProfileImageViewer';
import CoverCarousel from '@/components/profile/CoverCarousel';
import ProfileThemeBackdrop, { themedContentCard } from '@/components/profile/ProfileThemeBackdrop';
import { getProfileThemePreset } from '@/lib/profile/profileThemes';
import SocialLinksRow from '@/components/profile/SocialLinksRow';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useProfileHeaderDetails } from '@/lib/hooks/useProfileHeaderDetails';
import { messagingEligibilityService } from '@/lib/services/MessagingEligibilityService';

const authService = AuthService.getInstance();
const relationshipService = RelationshipService.getInstance();
const moderationService = ModerationService.getInstance();
const deepLinkService = DeepLinkService.getInstance();

type ProfileModalState = {
  visible: boolean;
  type: CustomModalType;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  action?: 'block' | 'unblock' | 'report' | 'cancel_friend_request';
};

type PublicProfileTab = 'timeline' | 'limes' | 'reposts' | 'friends' | 'followers' | 'following' | 'communities' | 'about' | 'gallery' | 'deleted_posts';

/** What a member's profile shows to everyone who may see it. */
const PROFILE_TABS: PublicProfileTab[] = ['timeline', 'limes', 'reposts', 'friends', 'followers', 'following', 'communities', 'about', 'gallery'];

export default function UserProfileScreen() {
  const router = useRouter();
  const { isDark, colors } = useAppTheme();
  const { username } = useLocalSearchParams<{ username: string }>();

  const [activeTab, setActiveTab] = useState<PublicProfileTab>('timeline');

  const [isFollowing, setIsFollowing] = useState(false);
  const [friendshipStatus, setFriendshipStatus] = useState<'none' | 'outgoing' | 'incoming' | 'accepted'>('none');
  const [isFriendshipChecked, setIsFriendshipChecked] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [isBlockedByMe, setIsBlockedByMe] = useState(false);
  const [isBlockedByOther, setIsBlockedByOther] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<ProfileModalState>({ visible: false, type: 'info', title: '', message: '' });
  const [presence, setPresence] = useState<PresenceState | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [deletedPosts, setDeletedPosts] = useState<UserDeletedPostRecord[]>([]);
  const [deletedPostsLoading, setDeletedPostsLoading] = useState(false);
  const [shareVisible, setShareVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [avatarViewerVisible, setAvatarViewerVisible] = useState(false);

  const currentUser = authService.getCurrentUser();
  const currentUserId = currentUser?.uid;
  const { resource: publicProfileResource, refresh: refreshProfile } = useProfileResource({ kind: 'public', viewerId: currentUserId ?? 'anonymous', username: username ?? '' });
  const profile = publicProfileResource.data?.profile ?? null;
  const profileUserId = profile?.uid;
  const profileDetails = { friends: publicProfileResource.data?.friends ?? [], communities: publicProfileResource.data?.communities ?? [] };
  const isLoading = !publicProfileResource.data && (publicProfileResource.status === 'idle' || publicProfileResource.status === 'hydrating');
  const refreshing = publicProfileResource.status === 'refreshing' && Boolean(publicProfileResource.data);
  const profileError = error ?? publicProfileResource.error?.message ?? null;

  useEffect(() => {
    adminAccessService.requireAdmin()
      .then(() => setIsAdmin(true))
      .catch(() => setIsAdmin(false));
  }, []);

  const loadDeletedPosts = useCallback(async () => {
    if (!profileUserId) return;
    try {
      setDeletedPostsLoading(true);
      const posts = await adminContentService.getUserDeletedPosts(profileUserId);
      setDeletedPosts(posts);
    } catch {
      setDeletedPosts([]);
    } finally {
      setDeletedPostsLoading(false);
    }
  }, [profileUserId]);

  useEffect(() => {
    if (activeTab === 'deleted_posts' && isAdmin) {
      void loadDeletedPosts();
    }
  }, [activeTab, isAdmin, loadDeletedPosts]);

  const handleRestorePost = async (postId: string) => {
    try {
      setDeletedPostsLoading(true);
      void interactionFeedbackService.play('post');
      const res = await adminContentService.restoreContent({
        contentType: 'post',
        contentId: postId,
        restoreReason: 'Restored from user profile by Admin',
      });
      if (res.success) {
        void interactionFeedbackService.play('success');
        setDeletedPosts((prev) => prev.filter((p) => p.id !== postId));
        setModal({ visible: true, type: 'success', title: 'Post Restored', message: 'The post has been restored to the public feed.' });
        void refreshProfile();
      } else {
        throw new Error(res.error || 'Failed to restore post');
      }
    } catch (err: unknown) {
      setModal({ visible: true, type: 'danger', title: 'Restore Failed', message: err instanceof Error ? err.message : 'Could not restore post.' });
      void interactionFeedbackService.play('warning');
    } finally {
      setDeletedPostsLoading(false);
    }
  };

  useEffect(() => {
    if (!profile?.uid) return;
    void presenceService.getPresence(profile.uid).then(setPresence).catch(() => setPresence(null));
  }, [profile?.uid]);

  // A status check that started before a tap must not overwrite the tap's result.
  const relationshipCheckRef = useRef(0);
  const friendMutationRef = useRef(false);

  const loadRelationshipState = useCallback(async () => {
    if (!profile) return;
    const checkId = ++relationshipCheckRef.current;
    setError(null);
    try {
        setIsBlockedByMe(publicProfileResource.data?.isBlockedByMe === true);
        setIsBlockedByOther(publicProfileResource.data?.isBlockedByOther === true);
        if (currentUserId && currentUserId !== profile.uid) {
          const [isFol, fStatus, blockStatus] = await Promise.all([
            relationshipService.checkFollowStatus(currentUserId, profile.uid).catch(() => false),
            relationshipService.checkFriendshipDirection(currentUserId, profile.uid).catch(() => 'none' as const),
            relationshipService.checkBlockStatus(currentUserId, profile.uid),
          ]);
          if (checkId !== relationshipCheckRef.current || friendMutationRef.current) return;
          setIsFollowing(isFol);
          setFriendshipStatus(fStatus);
          setIsFriendshipChecked(true);
          setIsBlockedByMe(publicProfileResource.data?.isBlockedByMe === true || blockStatus.isBlockedByMe);
          setIsBlockedByOther(publicProfileResource.data?.isBlockedByOther === true || blockStatus.isBlockedByOther);
        }
    } catch (loadError: unknown) {
      console.error('[UserProfileScreen.loadRelationshipState]', loadError);
    }
  }, [currentUserId, profile, publicProfileResource.data]);

  useEffect(() => {
    void loadRelationshipState();
  }, [loadRelationshipState]);

  const [tabRefreshKey, setTabRefreshKey] = useState(0);
  const headerDetails = useProfileHeaderDetails(profileUserId, tabRefreshKey);

  const onRefresh = useCallback(() => {
    setTabRefreshKey((prev) => prev + 1);
    void refreshProfile();
  }, [refreshProfile]);

  const followMutationRef = useRef(false);
  const handleFollowToggle = async () => {
    if (!currentUserId || !profile || followMutationRef.current) return;
    // The tap wins over any status check still in flight, so the button never flips back and needs a second tap.
    followMutationRef.current = true;
    friendMutationRef.current = true;
    relationshipCheckRef.current += 1;
    const nextState = !isFollowing;
    setIsFollowing(nextState);
    void interactionFeedbackService.play('selection');
    try {
      await relationshipService.setFollowing(currentUserId, profile.uid, nextState);
      await profileResourceService.adjustOwnStats(currentUserId, { following: nextState ? 1 : -1 });
      void refreshProfile();
    } catch {
      setIsFollowing(!nextState);
      setModal({ visible: true, type: 'danger', title: 'Action failed', message: 'Could not update follow status.' });
    } finally {
      followMutationRef.current = false;
      friendMutationRef.current = false;
    }
  };

  const handleRespondToRequest = async (action: 'accept' | 'decline') => {
    if (!currentUserId || !profile) return;
    friendMutationRef.current = true;
    relationshipCheckRef.current += 1;
    setActionLoading(true);
    setFriendshipStatus(action === 'accept' ? 'accepted' : 'none');
    try {
      await relationshipService.respondToFriendRequest(profile.uid, currentUserId, action);
      if (action === 'accept') await profileResourceService.adjustOwnStats(currentUserId, { friends: 1 });
      relationshipRequestResourceService.removeUserFromCachedRequests(profile.uid);
      void refreshProfile();
    } catch (respondError: unknown) {
      setFriendshipStatus('incoming');
      setModal({ visible: true, type: 'danger', title: 'Action failed', message: respondError instanceof Error ? respondError.message : 'Could not update the friend request.' });
    } finally {
      friendMutationRef.current = false;
      setActionLoading(false);
    }
  };

  const handleFriendRequest = async () => {
    if (!currentUserId || !profile) return;
    if (friendshipStatus === 'incoming') {
      await handleRespondToRequest('accept');
      return;
    }
    if (friendshipStatus === 'outgoing') {
      setModal({
        visible: true,
        type: 'warning',
        title: 'Cancel Friend Request?',
        message: `Are you sure you want to cancel your friend request to @${profile.userName}?`,
        confirmText: 'Cancel Request',
        cancelText: 'Keep Request',
        action: 'cancel_friend_request',
      });
      return;
    }
    if (friendshipStatus === 'accepted') {
      setModal({
        visible: true,
        type: 'danger',
        title: 'Remove Friend?',
        message: `Are you sure you want to remove @${profile.userName} as a friend?`,
        confirmText: 'Remove Friend',
        cancelText: 'Keep Friend',
        action: 'cancel_friend_request',
      });
      return;
    }
    friendMutationRef.current = true;
    relationshipCheckRef.current += 1;
    setActionLoading(true);
    setFriendshipStatus('outgoing');
    try {
      await relationshipService.sendFriendRequest(currentUserId, profile.uid);
      void refreshProfile();
    } catch {
      setFriendshipStatus('none');
      setModal({ visible: true, type: 'danger', title: 'Action failed', message: 'Could not send friend request.' });
    } finally {
      friendMutationRef.current = false;
      setActionLoading(false);
    }
  };

  const handleMessage = async () => {
    if (!profile || actionLoading) return;
    setActionLoading(true);
    // Check first, so a member who can't message this person is told why instead of hitting a send error in the chat.
    const eligibility = await messagingEligibilityService.check(profile.uid);
    setActionLoading(false);
    if (!eligibility.allowed) {
      setModal({ visible: true, type: 'info', title: "Can't message yet", message: eligibility.message });
      return;
    }
    router.push({ pathname: '/chat/[id]', params: { id: profile.uid } });
  };

  const handleProfileModeration = async () => {
    if (!profile || !modal.action) return setModal((previous) => ({ ...previous, visible: false }));
    setActionLoading(true);
    friendMutationRef.current = true;
    relationshipCheckRef.current += 1;
    try {
      if (modal.action === 'cancel_friend_request') {
        if (currentUserId) {
          relationshipResourceService.removeUserFromCachedRelationships(currentUserId, profile.uid);
          relationshipRequestResourceService.removeUserFromCachedRequests(profile.uid);
          void conversationResourceService.removeConversation(currentUserId, profile.uid);
        }
        if (friendshipStatus === 'outgoing') {
          await relationshipService.cancelPendingFriendRequest(currentUserId ?? '', profile.uid);
        } else {
          await relationshipService.cancelOrRemoveFriend(currentUserId ?? '', profile.uid, 'accepted');
        }
        const wasAccepted = friendshipStatus === 'accepted';
        setFriendshipStatus('none');
        if (wasAccepted && currentUserId) await profileResourceService.adjustOwnStats(currentUserId, { friends: -1 });
        setModal((previous) => ({ ...previous, visible: false, action: undefined }));
        void refreshProfile();
        return;
      }
      if (modal.action === 'block') {
        if (currentUserId) {
          relationshipResourceService.removeUserFromCachedRelationships(currentUserId, profile.uid);
          relationshipRequestResourceService.removeUserFromCachedRequests(profile.uid);
          void conversationResourceService.removeConversation(currentUserId, profile.uid);
        }
        await relationshipService.blockUser(profile.uid);
        if (currentUserId) void discoverResourceService.removeSuggestion(currentUserId, profile.uid).catch(() => undefined);
        setIsBlockedByMe(true);
        setIsFollowing(false);
        setFriendshipStatus('none');
      } else if (modal.action === 'unblock') {
        await relationshipService.unblockUser(profile.uid);
        setIsBlockedByMe(false);
        void refreshProfile();
      } else {
        await moderationService.reportUser({ targetId: profile.uid, reasonCategory: 'account', reason: 'Suspicious account activity', routePath: `/profile/${profile.userName}` });
      }
      setModal({ visible: true, type: 'success', title: modal.action === 'report' ? 'Report submitted' : 'Profile updated', message: modal.action === 'report' ? 'Thank you. Our moderation team will review this report.' : 'Your block settings were updated.' });
    } catch (moderationError: unknown) {
      console.error('[UserProfileScreen.handleProfileModeration]', moderationError);
      setModal({ visible: true, type: 'danger', title: 'Action failed', message: 'The request could not be completed. Please try again.' });
    } finally {
      friendMutationRef.current = false;
      setActionLoading(false);
    }
  };

  const isOwnProfile = profile && currentUserId && profile.uid === currentUserId;
  const displayName = profile ? `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() || profile.userName : username || 'User';
  const isFriend = friendshipStatus === 'accepted'
    // Until the friendship is checked, the friends loaded with the profile tell.
    || (!isFriendshipChecked && profileDetails.friends.some((friend) => friend.id === currentUserId));
  // 'friends' and 'private' both keep everything below the header for the member's friends, like on the website.
  const canViewContent = !profile || (profile.visibility ?? 'public') === 'public' || Boolean(isOwnProfile) || isFriend;
  const coverImage = profile?.coverPhoto || profile?.coverImage || profile?.coverPicture;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />

      {/* Header Bar */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back" style={{ padding: 6, marginRight: 10 }}>
          <Ionicons name="chevron-back" size={26} color={colors.icon} />
        </TouchableOpacity>
        <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 }}>
          {displayName}
        </Text>
        <TouchableOpacity onPress={() => setShareVisible(true)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Share profile" style={{ padding: 6 }}>
          <Ionicons name="share-outline" size={22} color={colors.icon} />
        </TouchableOpacity>
        {!isOwnProfile && profile ? (
          <TouchableOpacity onPress={() => setModal({ visible: true, type: 'warning', title: isBlockedByMe ? 'Unblock user?' : 'Block user?', message: isBlockedByMe ? `Allow @${profile.userName} to interact with you again?` : `@${profile.userName} will no longer be able to interact with you.`, action: isBlockedByMe ? 'unblock' : 'block' })} hitSlop={8} accessibilityRole="button" accessibilityLabel={isBlockedByMe ? 'Unblock user' : 'Block user'} style={{ padding: 6 }}>
            <Ionicons name={isBlockedByMe ? 'person-add-outline' : 'ban-outline'} size={21} color={colors.icon} />
          </TouchableOpacity>
        ) : null}
      </View>

      {isLoading ? (
        <ProfileSkeleton variant="public" />
      ) : !profile ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
          <Ionicons name="person-circle-outline" size={52} color="#94a3b8" />
          <Text style={{ color: colors.secondaryText, textAlign: 'center', lineHeight: 21, marginTop: 12 }}>{profileError || 'This profile is unavailable.'}</Text>
          <TouchableOpacity onPress={() => void refreshProfile()} style={{ backgroundColor: '#10b981', paddingHorizontal: 22, paddingVertical: 11, borderRadius: 999, marginTop: 16 }}><Text style={{ color: '#fff', fontWeight: '800' }}>Retry</Text></TouchableOpacity>
        </View>
      ) : isBlockedByOther || isBlockedByMe ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="person-remove-outline" size={30} color={colors.mutedText} />
          </View>
          <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800', marginTop: 14 }}>Profile Unavailable</Text>
          <Text style={{ color: colors.secondaryText, textAlign: 'center', lineHeight: 20, marginTop: 6 }}>You can&apos;t view this profile because one of you has blocked the other.</Text>
          {isBlockedByMe ? (
            <TouchableOpacity onPress={() => setModal({ visible: true, type: 'warning', title: 'Unblock user?', message: `Allow @${profile.userName} to interact with you again?`, action: 'unblock' })} style={{ marginTop: 16, backgroundColor: colors.accent, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 14 }}>
              <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Unblock User</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
        <View style={{ flex: 1 }}>
        <ProfileThemeBackdrop theme={profile.profileTheme} />
        <ScrollView
          style={{ flex: 1, backgroundColor: getProfileThemePreset(profile.profileTheme) ? 'transparent' : colors.canvas }}
          contentContainerStyle={{ paddingBottom: 60 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#10b981" />}
        >
          {profileError ? <TouchableOpacity onPress={() => void refreshProfile()} style={{ marginHorizontal: 16, marginTop: 10, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, backgroundColor: colors.warningSurface }}><Text style={{ color: colors.warningText, textAlign: 'center', fontSize: 12, fontWeight: '700' }}>Showing saved profile · Tap to retry</Text></TouchableOpacity> : null}
          {/* ── Cover Photo Banner ── */}
          <CoverCarousel userId={profile.uid} fallbackUrl={coverImage} height={130} disabled={isBlockedByOther} />

          {/* ── Profile Header Body ── */}
          <View style={{ backgroundColor: colors.surface, paddingHorizontal: 20, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: -40, marginBottom: 12 }}>
              <TouchableOpacity activeOpacity={0.85} onPress={() => setAvatarViewerVisible(true)} accessibilityRole="imagebutton" accessibilityLabel={`View ${displayName}'s profile picture fullscreen`} style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.surface, padding: 3, elevation: 4 }}>
                <UserAvatar userId={profile?.uid} profileImage={profile?.profilePicture} firstName={profile?.firstName || username} size={78} />
                {presence && presence.status !== 'offline' ? <View accessibilityLabel={ACTIVITY_STATUS_LABELS[presence.status]} style={{ position: 'absolute', right: 2, bottom: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: ACTIVITY_STATUS_COLORS[presence.status], borderWidth: 3, borderColor: colors.surface }} /> : null}
              </TouchableOpacity>

              {/* Public Actions (Follow, Add Friend, Message) */}
              {!isOwnProfile && (
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <TouchableOpacity
                    onPress={() => void handleFollowToggle()}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isFollowing }}
                    style={{
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      borderRadius: 20,
                      backgroundColor: isFollowing ? colors.control : colors.accent,
                      borderWidth: 1,
                      borderColor: isFollowing ? colors.border : colors.accent,
                    }}
                  >
                    <Text style={{ color: isFollowing ? colors.text : colors.onAccent, fontWeight: '800', fontSize: 13 }}>
                      {isFollowing ? 'Following' : '+ Follow'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => void handleFriendRequest()}
                    disabled={actionLoading}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: 20,
                      backgroundColor: friendshipStatus === 'accepted' ? colors.successSurface : friendshipStatus === 'outgoing' ? colors.warningSurface : '#047857',
                      borderWidth: friendshipStatus === 'outgoing' ? 1 : 0,
                      borderColor: colors.warningText,
                    }}
                  >
                    <Text style={{ color: friendshipStatus === 'accepted' ? colors.successText : friendshipStatus === 'outgoing' ? colors.warningText : '#ffffff', fontWeight: '700', fontSize: 13 }}>
                      {friendshipStatus === 'accepted' ? 'Remove Friend' : friendshipStatus === 'outgoing' ? 'Cancel Request' : friendshipStatus === 'incoming' ? 'Accept' : 'Add Friend'}
                    </Text>
                  </TouchableOpacity>

                  {friendshipStatus === 'incoming' ? (
                    <TouchableOpacity
                      onPress={() => void handleRespondToRequest('decline')}
                      disabled={actionLoading}
                      accessibilityRole="button"
                      accessibilityLabel="Decline friend request"
                      style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Ionicons name="close" size={18} color={colors.icon} />
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    onPress={handleMessage}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 18,
                      backgroundColor: colors.control,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.icon} />
                  </TouchableOpacity>
                </View>
              )}
            </View>

            <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }}>{displayName}</Text>
            <Text style={{ fontSize: 14, color: colors.mutedText, marginTop: 2 }}>@{profile?.userName || username}</Text>
            {headerDetails.country || headerDetails.joinedAtMs ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 }}>
                {headerDetails.country ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="location-outline" size={14} color={colors.mutedText} /><Text style={{ color: colors.mutedText, fontSize: 13 }}>{headerDetails.country}</Text></View> : null}
                {headerDetails.joinedAtMs ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><Ionicons name="calendar-outline" size={14} color={colors.mutedText} /><Text style={{ color: colors.mutedText, fontSize: 13 }}>Joined {new Date(headerDetails.joinedAtMs).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text></View> : null}
              </View>
            ) : null}
            <Text style={{ fontSize: 14, color: profile.bio ? colors.secondaryText : colors.mutedText, marginTop: 8, lineHeight: 20 }}>{profile.bio || 'No bio available'}</Text>
            <View style={{ marginTop: 10 }}><SocialLinksRow socialLinks={headerDetails.socialLinks} compact /></View>

            {/* Stats Bar */}
            <View style={{ flexDirection: 'row', marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border }}>
              <View style={{ marginRight: 24, alignItems: 'center' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{profile.postsCount ?? 0}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: colors.mutedText }}>Posts</Text>
              </View>
              <TouchableOpacity onPress={() => setActiveTab('followers')} disabled={!canViewContent} accessibilityRole="button" accessibilityLabel={`${profile.followersCount ?? 0} followers`} hitSlop={8} style={{ marginRight: 24, alignItems: 'center' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{profile.followersCount ?? 0}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: colors.mutedText }}>Followers</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setActiveTab('following')} disabled={!canViewContent} accessibilityRole="button" accessibilityLabel={`${profile.followingCount ?? 0} following`} hitSlop={8} style={{ marginRight: 24, alignItems: 'center' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{profile.followingCount ?? 0}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: colors.mutedText }}>Following</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setActiveTab('friends')} disabled={!canViewContent} accessibilityRole="button" accessibilityLabel={`${profile.friendsCount ?? 0} friends`} hitSlop={8} style={{ alignItems: 'center' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{profile.friendsCount ?? 0}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: colors.mutedText }}>Friends</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ── Public Sliding Tab Selection Bar ── */}
          {!canViewContent ? (
            <View style={{ padding: 22, alignItems: 'center', backgroundColor: colors.surface }}>
              <Ionicons name="lock-closed-outline" size={26} color={colors.icon} />
              <Text style={{ color: colors.text, fontWeight: '700', marginTop: 8 }}>{profile.visibility === 'private' ? 'This account is private.' : 'Only friends can see this profile.'}</Text>
              <Text style={{ color: colors.secondaryText, marginTop: 4, textAlign: 'center' }}>Become friends with @{profile.userName} to see their posts, Limes, photos and friends.</Text>
            </View>
          ) : null}
          {canViewContent || isAdmin ? <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}
          >
            {([
              ...(canViewContent ? PROFILE_TABS : []),
              ...(isAdmin ? ['deleted_posts' as const] : []),
            ]).map((tab) => {
              const isActive = activeTab === tab;
              const label =
                tab === 'timeline'
                  ? 'Posts'
                  : tab === 'limes'
                  ? 'Limes'
                  : tab === 'reposts'
                  ? 'Reposts'
                  : tab === 'deleted_posts'
                  ? '🛡️ Deleted (Admin)'
                  : tab.charAt(0).toUpperCase() + tab.slice(1);
              return (
                <TouchableOpacity
                  key={tab}
                  onPress={() => setActiveTab(tab)}
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 8,
                    borderRadius: 20,
                    backgroundColor: isActive
                      ? (tab === 'deleted_posts' ? '#ef4444' : colors.selectedControl)
                      : colors.control,
                  }}
                  activeOpacity={0.8}
                >
                  <Text
                    style={{
                      color: isActive
                        ? (tab === 'deleted_posts' ? '#ffffff' : colors.selectedText)
                        : (tab === 'deleted_posts' ? '#ef4444' : colors.secondaryText),
                      fontWeight: isActive ? '800' : '600',
                      fontSize: 13,
                    }}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView> : null}

          {/* ── Tab Content Views ── */}
          {canViewContent || (isAdmin && activeTab === 'deleted_posts') ? <View style={getProfileThemePreset(profile?.profileTheme) ? [themedContentCard(colors.canvas), { paddingTop: 12 }] : { marginTop: 12 }}>
            {activeTab === 'timeline' && (
              <TimelineTab userId={profile ? profile.uid : username} />
            )}

            {activeTab === 'limes' && (
              <LimesTab userId={profile ? profile.uid : username} refreshKey={tabRefreshKey} />
            )}

            {activeTab === 'reposts' && (
              <ProfileRepostsTab userId={profile ? profile.uid : username} refreshKey={tabRefreshKey} />
            )}

            {activeTab === 'friends' && <ProfileFriendsList viewerId={currentUserId ?? ''} friends={profileDetails.friends} />}

            {(activeTab === 'followers' || activeTab === 'following') && profile ? (
              <ProfileConnectionsList key={activeTab} ownerId={profile.uid} viewerId={currentUserId ?? ''} section={activeTab} refreshKey={tabRefreshKey} />
            ) : null}

            {activeTab === 'communities' && (
              <View style={{ padding: 16, backgroundColor: colors.surface, borderRadius: 16, marginHorizontal: 16 }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text, marginBottom: 12 }}>Joined Communities</Text>
                {profileDetails.communities.length ? profileDetails.communities.map((community: PublicProfileResult['communities'][number]) => <TouchableOpacity key={community.id} onPress={() => router.push({ pathname: '/communities/[id]', params: { id: community.id } })} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}><Text style={{ fontWeight: '700', color: colors.text }}>{community.title}</Text><Text style={{ color: colors.mutedText, marginTop: 2 }}>{community.membershipCount.toLocaleString()} {community.membershipCount === 1 ? 'member' : 'members'}</Text></TouchableOpacity>) : <Text style={{ fontSize: 13, color: colors.mutedText }}>No visible communities.</Text>}
              </View>
            )}

            {activeTab === 'about' && (
              <AboutTab profile={profile ?? ({ uid: username, firstName: username, lastName: '', userName: username, email: '', accountType: 'regular' } as UserProfile)} isOwnProfile={Boolean(isOwnProfile)} />
            )}

            {activeTab === 'gallery' && (
              <GalleryTab userId={profile ? profile.uid : username} refreshKey={tabRefreshKey} />
            )}

            {activeTab === 'deleted_posts' && (
              <View style={{ paddingHorizontal: 16 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
                    Admin Deleted Posts ({deletedPosts.length})
                  </Text>
                  <TouchableOpacity onPress={() => void loadDeletedPosts()}>
                    <Ionicons name="refresh" size={18} color={colors.accent} />
                  </TouchableOpacity>
                </View>

                {deletedPostsLoading ? (
                  <DeletedPostCardsSkeleton count={2} />
                ) : deletedPosts.length === 0 ? (
                  <View style={{ padding: 36, alignItems: 'center', backgroundColor: colors.surface, borderRadius: 16, borderWidth: 1, borderColor: colors.border }}>
                    <Ionicons name="checkmark-circle-outline" size={40} color="#10b981" />
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14, marginTop: 10 }}>
                      No Deleted Posts
                    </Text>
                    <Text style={{ color: colors.mutedText, fontSize: 12, marginTop: 4 }}>
                      This user has no moderation-deleted posts.
                    </Text>
                  </View>
                ) : (
                  deletedPosts.map((deletedPost) => (
                    <View
                      key={deletedPost.id}
                      style={{
                        backgroundColor: colors.surface,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: colors.border,
                        padding: 14,
                        marginBottom: 12,
                      }}
                    >
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(239, 68, 68, 0.1)', alignItems: 'center', justifyContent: 'center', marginRight: 6 }}>
                            <Ionicons name="trash" size={12} color="#ef4444" />
                          </View>
                          <Text style={{ color: '#ef4444', fontWeight: '800', fontSize: 12 }}>
                            Deleted Post
                          </Text>
                        </View>
                        <Text style={{ color: colors.mutedText, fontSize: 11 }}>
                          {deletedPost.deletedAt ? new Date(deletedPost.deletedAt).toLocaleDateString() : 'Removed'}
                        </Text>
                      </View>

                      {deletedPost.caption ? (
                        <Text style={{ color: colors.text, fontSize: 13, lineHeight: 19, marginVertical: 4 }}>
                          {deletedPost.caption}
                        </Text>
                      ) : null}

                      <View style={{ marginTop: 6, padding: 8, borderRadius: 10, backgroundColor: isDark ? '#27272a' : '#fef2f2', borderLeftWidth: 3, borderLeftColor: '#ef4444' }}>
                        <Text style={{ color: '#ef4444', fontSize: 11, fontWeight: '700' }}>
                          Reason: {deletedPost.deletionReason}
                        </Text>
                        {deletedPost.deletedByName ? (
                          <Text style={{ color: colors.mutedText, fontSize: 10, marginTop: 1 }}>
                            Removed by: {deletedPost.deletedByName}
                          </Text>
                        ) : null}
                      </View>

                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                        <TouchableOpacity
                          onPress={() => void handleRestorePost(deletedPost.id)}
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 7,
                            borderRadius: 10,
                            backgroundColor: '#10b981',
                            flexDirection: 'row',
                            alignItems: 'center',
                          }}
                        >
                          <Ionicons name="refresh" size={13} color="#ffffff" style={{ marginRight: 4 }} />
                          <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>
                            Restore Post
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}
          </View> : null}
          <CopyrightFooter />
        </ScrollView>
        </View>
      )}
      {!isOwnProfile && profile && !isBlockedByMe && !isBlockedByOther ? <TouchableOpacity onPress={() => setReportVisible(true)} style={{ position: 'absolute', right: 18, bottom: 24, backgroundColor: '#fff', borderWidth: 1, borderColor: '#fecaca', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 }}><Text style={{ color: '#b91c1c', fontWeight: '700' }}>Report</Text></TouchableOpacity> : null}
      <CustomModal
        visible={modal.visible}
        type={modal.type}
        title={modal.title}
        message={modal.message}
        confirmText={modal.confirmText || (modal.action ? 'Confirm' : 'OK')}
        cancelText={modal.cancelText || (modal.action ? 'Cancel' : undefined)}
        isLoading={actionLoading}
        onConfirm={modal.action ? () => void handleProfileModeration() : undefined}
        onClose={() => setModal((previous) => ({ ...previous, visible: false, action: undefined }))}
      />
      {profile ? <ProfileImageViewer visible={avatarViewerVisible} imageUrl={isBlockedByOther ? null : profile.profilePicture} label={displayName} onClose={() => setAvatarViewerVisible(false)} /> : null}
      {profile && reportVisible ? (
        <ReportPostModal
          visible
          target={{ contentType: 'user', targetId: profile.uid, reportedUserId: profile.uid, routePath: `/profile/viewOtherProfile/${profile.userName}`, previewText: `@${profile.userName}`, label: 'Profile' }}
          onClose={() => setReportVisible(false)}
        />
      ) : null}
      {profile ? (
        <ShareContentSheet
          visible={shareVisible}
          currentUserId={currentUserId ?? ''}
          contentLabel="profile"
          title={`@${profile.userName} on Ourlime`}
          message={`Check out @${profile.userName}'s profile on Ourlime:\n\n${deepLinkService.getProfileShareUrl(profile.userName)}`}
          url={deepLinkService.getProfileShareUrl(profile.userName)}
          onClose={() => setShareVisible(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}
