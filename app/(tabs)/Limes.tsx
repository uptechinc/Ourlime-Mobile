import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  View,
  Text,
  StyleSheet,
  Dimensions,
  FlatList,
  TouchableOpacity,
  StatusBar,
  Pressable,
  ActivityIndicator,
  Linking,
  ScrollView,
  Platform,
  RefreshControl,
  useWindowDimensions,
  type AppStateStatus,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, type ImageLoadEventData } from 'expo-image';
import { LimesFeedSkeleton } from '@/components/limes/LimesFeedSkeleton';
import Icon from 'react-native-vector-icons/Feather';
import {
  Heart,
  MessageCircle,
  Repeat2,
  Send,
  Volume2,
  VolumeX,
  Play,
  Plus,
  Compass,
  MoreVertical,
  Maximize2,
  Minimize2,
  ChevronLeft,
  X,
} from 'lucide-react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEventListener } from 'expo';
import { toast } from 'sonner-native';
import { useRouter, useLocalSearchParams, useIsFocused, type Href } from 'expo-router';
import { usePlaybackInteraction } from '@/lib/hooks/usePlaybackInteraction';
import { PlaybackSeekBar } from '@/components/media/PlaybackSeekBar';
import type { PlaybackSpeed } from '@/lib/services/PlaybackInteractionService';
import CreateLimeModal from '@/components/limes/CreateLimeModal';
import EditLimeModal from '@/components/limes/EditLimeModal';
import CommentsModal from '@/components/home/MiddleSection/MiddleSectionComponent/CommentsModal/CommentsModal';
import ReportLimeModal from '@/components/limes/ReportLimeModal';
import LimeCategorySheet from '@/components/limes/LimeCategorySheet';
import LimeOptionsSheet from '@/components/limes/LimeOptionsSheet';
import ShareContentSheet from '@/components/sharing/ShareContentSheet';
import CustomModal from '@/components/ui/CustomModal';
import type { Reel } from '@/types/userTypes';
import type { PostItem } from '@/lib/services/PostService';
import { limeService } from '@/lib/services/LimeService';
import { limeMediaLinkService } from '@/lib/services/LimeMediaLinkService';
import { useLikeSync } from '@/lib/hooks/useLikeSync';
import { LatestChoiceSaver } from '@/lib/helpers/latestChoice';
import { AuthService } from '@/lib/services/AuthService';
import type { UserProfile } from '@/lib/services/AuthService';
import { deepLinkService } from '@/lib/services/DeepLinkService';
import { limeThumbnailService } from '@/lib/services/LimeThumbnailService';
import { LimeResourceService } from '@/lib/services/LimeResourceService';
import { LimeMediaPreloadService } from '@/lib/services/LimeMediaPreloadService';
import { LimeVisualPlaceholder } from '@/components/limes/LimeVisualPlaceholder';
import { useLimeFeedResource } from '@/lib/hooks/useLimeFeedResource';
import { ensureMediaUrl } from '@/lib/helpers/mediaUrl';
import AnimatedActionButton from '@/components/ui/AnimatedActionButton';
import SaveButton from '@/components/ui/SaveButton';
import Animated, { cancelAnimation, Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { PlayfulFloatingHeart, type PlayfulFloatingHeartRef } from '@/components/ui/PlayfulFloatingHeart';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';
import { useResourceStore } from '@/lib/store/useResourceStore';
import { formatCompactCount, viewTracker } from '@/lib/services/ViewTracker';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import UserAvatar from '@/components/ui/UserAvatar';
import { getLimeRailLayout, getLimeVideoFrame, LIME_SEEK_STRIP } from '@/lib/helpers/responsiveLayout';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const authService = AuthService.getInstance();
const limeResourceService = LimeResourceService.getInstance();
const limeMediaPreloadService = LimeMediaPreloadService.getInstance();

type ReportTarget = {
  reelId: string;
  reportedUserId: string;
  reportType: 'lime' | 'user';
};

/** Shapes of covers already seen, so a Lime doesn't jump into place when it is shown again. */
const limeAspects = new Map<string, number>();
const DEFAULT_LIME_ASPECT = 9 / 16;

type LimeReposter = NonNullable<Reel['repostedBy']>[number];

/** Adds (from the signed-in account) or removes the viewer in a Lime's 'Reposted by' list. */
const withViewerReposter = (reposters: LimeReposter[], viewerId: string, reposted: boolean): LimeReposter[] => {
  if (!reposted) return reposters.filter((reposter) => reposter.userId !== viewerId);
  if (reposters.some((reposter) => reposter.userId === viewerId)) return reposters;
  const cachedProfile = useResourceStore.getState().ownProfiles[viewerId]?.data?.profile;
  const authUser = authService.getCurrentUser();
  const [firstName = 'You', ...lastNameParts] = (authUser?.displayName ?? '').split(' ').filter(Boolean);
  return [{
    userId: viewerId,
    userName: cachedProfile?.userName || 'you',
    firstName: cachedProfile?.firstName || firstName,
    lastName: cachedProfile?.lastName ?? lastNameParts.join(' '),
    profileImage: cachedProfile?.profilePicture || authUser?.photoURL || undefined,
  }, ...reposters];
};

/** Fills the viewer's entry with their full profile (real photo and username). */
const withViewerProfile = (reposters: LimeReposter[], viewerId: string, profile: UserProfile): LimeReposter[] => reposters.map((reposter) => (
  reposter.userId === viewerId ? {
    ...reposter,
    userName: profile.userName || reposter.userName,
    firstName: profile.firstName || reposter.firstName,
    lastName: profile.lastName || reposter.lastName,
    profileImage: profile.profilePicture || reposter.profileImage,
  } : reposter
));

export function reelToPostItem(reel: Reel): PostItem {
  const createdAtMs = reel.createdAt instanceof Date
    ? reel.createdAt.getTime()
    : typeof reel.createdAt === 'number'
    ? reel.createdAt
    : Date.now();

  return {
    id: reel.id,
    origin: 'home',
    userId: reel.authorUserId,
    user: {
      id: reel.authorUserId,
      firstName: reel.user?.firstName || 'Lime',
      lastName: reel.user?.lastName || 'Creator',
      userName: reel.user?.userName || 'user',
      profileImage: reel.user?.profileImage,
    },
    type: 'regular',
    caption: reel.caption || '',
    description: '',
    visibility: reel.visibility === 'private' || reel.visibility === 'friends' ? reel.visibility : 'public',
    hashtags: [],
    media: [
      {
        id: reel.id,
        type: 'video',
        typeUrl: reel.media.typeUrl,
        fileName: reel.media.fileName,
      },
    ],
    stats: {
      likes: reel.stats?.likes ?? (Array.isArray(reel.likes) ? reel.likes.length : 0),
      comments: reel.stats?.comments ?? 0,
      shares: reel.stats?.shares ?? 0,
    },
    likedUserIds: Array.isArray(reel.likes) ? reel.likes : [],
    mentions: (reel.caption?.match(/@[\w.-]+/g)?.map((m) => m.slice(1)) ?? []),
    friendReferences: [],
    createdAt: new Date(createdAtMs).toISOString(),
  };
}

type ReposterAvatarProps = {
  reposter: LimeReposter;
  reposterIndex: number;
  visibleReposterCount: number;
};

// Same path as the web's lime-reposter-bubble-float keyframes (0/25/50/75/100%).
const FLOAT_STOPS = [0, 0.25, 0.5, 0.75, 1];
const FLOAT_X = [0, 4, -3, 2, 0];
const FLOAT_Y = [0, -5, 2, 5, 0];
const FLOAT_SCALE = [1, 1.025, 0.99, 1.015, 1];

/** Hook giving a reposter bubble the web's gentle floating motion. */
function useFloatingBubbleStyle(durationMs: number, delayFraction: number, reverse: boolean) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(delayFraction);
  useEffect(() => {
    if (reduceMotion) return;
    // Finite loops restarted from JS timers: an endless withRepeat keeps running after the view unmounts on RN 0.86
    // and floods the UI thread with errors (the cause of earlier freezes).
    const firstLapMs = durationMs * (1 - delayFraction);
    progress.value = delayFraction;
    progress.value = withTiming(1, { duration: firstLapMs, easing: Easing.linear });
    let loopTimer: ReturnType<typeof setInterval> | null = null;
    const lap = (): void => {
      progress.value = withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: durationMs, easing: Easing.linear }));
    };
    const firstLapTimer = setTimeout(() => {
      lap();
      loopTimer = setInterval(lap, durationMs);
    }, firstLapMs);
    return () => {
      clearTimeout(firstLapTimer);
      if (loopTimer) clearInterval(loopTimer);
      cancelAnimation(progress);
    };
  }, [delayFraction, durationMs, progress, reduceMotion]);
  return useAnimatedStyle(() => {
    const point = reverse ? 1 - progress.value : progress.value;
    return {
      transform: [
        { translateX: interpolate(point, FLOAT_STOPS, FLOAT_X) },
        { translateY: interpolate(point, FLOAT_STOPS, FLOAT_Y) },
        { scale: interpolate(point, FLOAT_STOPS, FLOAT_SCALE) },
      ],
    };
  });
}

function ReposterAvatar({
  reposter,
  reposterIndex,
  visibleReposterCount,
}: ReposterAvatarProps) {
  const durationMs = 3600 + reposterIndex * 350;
  // Web uses animation-delay: index * -0.55s; as a fraction of this bubble's cycle.
  const floatStyle = useFloatingBubbleStyle(durationMs, ((reposterIndex * 550) % durationMs) / durationMs, reposterIndex % 2 === 1);
  return (
    <Animated.View
      style={[
        styles.reposterBubbleShell,
        { marginLeft: reposterIndex === 0 ? 0 : -12, zIndex: visibleReposterCount - reposterIndex },
        floatStyle,
      ]}
    >
      <UserAvatar userId={reposter.userId} profileImage={reposter.profileImage} firstName={reposter.firstName || reposter.userName || 'L'} size={44} />
      {reposterIndex === 0 ? (
        <View style={styles.reposterBadge}>
          <Repeat2 size={10} color="#ffffff" strokeWidth={3} />
        </View>
      ) : null}
    </Animated.View>
  );
}

type ReposterOverflowBubbleProps = {
  hiddenCount: number;
};

/** The +N circle after the first three reposters (floats in reverse like the web). */
function ReposterOverflowBubble({ hiddenCount }: ReposterOverflowBubbleProps) {
  const floatStyle = useFloatingBubbleStyle(3600, 1200 / 3600, true);
  return (
    <Animated.View style={[styles.reposterOverflowBubble, floatStyle]}>
      <Text style={styles.reposterCountText}>+{hiddenCount}</Text>
    </Animated.View>
  );
}

export default function LimesScreen() {
  const [viewportHeight, setViewportHeight] = useState(SCREEN_HEIGHT);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(1);
  const [seeking, setSeeking] = useState(false);
  const router = useRouter();
  const { limeId, viewer, drafts: draftsParam } = useLocalSearchParams<{ limeId?: string; viewer?: string; drafts?: string }>();
  const isScreenFocused = useIsFocused();
  // Videos never play (or make sound) behind the access overlay when this account can't open Limes.
  const { getDecision: getPageDecision } = usePageAccess();
  const canViewLimes = getPageDecision('/limes').canRead;
  const isSharedViewer = viewer === '1';
  // A lime opened from a link is the first screen, with nothing to go back to: open the Limes feed instead.
  const handleViewerBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/Limes' as Href);
  }, [router]);
  // Android back on a linked lime with no history goes to the feed too, instead of closing the app.
  useEffect(() => {
    if (!isSharedViewer) return;
    const backSubscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (router.canGoBack()) return false;
      router.replace('/(tabs)/Limes' as Href);
      return true;
    });
    return () => backSubscription.remove();
  }, [isSharedViewer, router]);

  const [feedTab, setFeedTab] = useState<'forYou' | 'following'>('forYou');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  // The tabs need the room on the narrowest phones and while a category is showing.
  const showCreateLabel = screenWidth >= 360 && !activeCategory;
  const [categorySheetVisible, setCategorySheetVisible] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  // From a draft reminder: open the Lime composer on its drafts list.
  const [openLimeComposerOnDrafts, setOpenLimeComposerOnDrafts] = useState(false);
  useEffect(() => {
    if (draftsParam !== '1') return;
    setOpenLimeComposerOnDrafts(true);
    setIsCreateModalOpen(true);
    // Cleared so tapping another reminder later opens the drafts again.
    router.setParams({ drafts: undefined });
  }, [draftsParam, router]);
  const [commentReelId, setCommentReelId] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Reel | null>(null);
  const [editLimeVisible, setEditLimeVisible] = useState(false);
  const [editingReel, setEditingReel] = useState<Reel | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
  const [preloadAdjacentVideos, setPreloadAdjacentVideos] = useState(true);
  const [pagerScrolling, setPagerScrolling] = useState(false);
  const limesListRef = useRef<FlatList<Reel>>(null);
  const pagerSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const currentUserId = authService.getCurrentUser()?.uid || '';
  const { query, resource, refresh, loadMore } = useLimeFeedResource({
    userId: currentUserId,
    category: activeCategory ?? undefined,
    scope: feedTab,
  });

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refresh(true);
    } catch {
      // ignore
    } finally {
      setRefreshing(false);
    }
  }, [refresh]);
  const resourceData = resource?.data;
  const limesList = resourceData?.reels ?? [];
  const followingUserIds = useMemo(
    () => new Set(resourceData?.followingUserIds ?? []),
    [resourceData?.followingUserIds],
  );
  const friendUserIds = useMemo(
    () => new Set(resourceData?.friendUserIds ?? []),
    [resourceData?.friendUserIds],
  );
  const userRepostedReelIds = useMemo(
    () => new Set(resourceData?.userRepostedReelIds ?? []),
    [resourceData?.userRepostedReelIds],
  );
  const loading = Boolean(currentUserId) && !resourceData && resource?.status !== 'error';
  const isLoadingMore = resourceData?.isLoadingMore ?? false;
  const playbackAllowed = isScreenFocused
    && canViewLimes
    && appState === 'active'
    && !isCreateModalOpen
    && !commentReelId
    && !reportTarget
    && !categorySheetVisible;

  useEffect(() => {
    const stateSubscription = AppState.addEventListener('change', setAppState);
    const memorySubscription = AppState.addEventListener('memoryWarning', () => {
      setPreloadAdjacentVideos(false);
    });
    return () => {
      stateSubscription.remove();
      memorySubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!currentUserId || !limeId) return;
    void limeResourceService.ensureLime(query, limeId).then(() => setActiveIndex(0));
  }, [currentUserId, limeId, query]);

  const resetPager = useCallback(() => {
    setActiveIndex(0);
    requestAnimationFrame(() => {
      limesListRef.current?.scrollToOffset({ offset: 0, animated: false });
    });
  }, []);

  const handleFeedTabChange = useCallback((tab: 'forYou' | 'following') => {
    setFeedTab(tab);
    setActiveCategory(null);
    resetPager();
  }, [resetPager]);

  const handleSelectCategory = useCallback((category: string) => {
    setCategorySheetVisible(false);
    setActiveCategory(category);
    setFeedTab('forYou');
    resetPager();
  }, [resetPager]);

  const handleClearCategory = useCallback(() => {
    setCategorySheetVisible(false);
    setActiveCategory(null);
    setFeedTab('forYou');
    resetPager();
  }, [resetPager]);

  // One follow request at a time per creator, so a quick second tap cannot overtake the first.
  const followSaver = useMemo(() => new LatestChoiceSaver((creatorId, shouldFollow) => shouldFollow
    ? limeService.followUser(currentUserId, creatorId)
    : limeService.unfollowUser(currentUserId, creatorId)), [currentUserId]);

  const handleFollowToggle = useCallback(async (targetUserId: string, currentlyFollowing: boolean) => {
    if (!currentUserId) return;
    void limeResourceService.patchFollowing(query, targetUserId, !currentlyFollowing);
    const result = await followSaver.choose(targetUserId, !currentlyFollowing, currentlyFollowing);
    if (!result?.error) return;
    console.error('[handleFollowToggle] Error:', result.error);
    void limeResourceService.patchFollowing(query, targetUserId, result.stored);
    toast.error('Could not update follow status. Please try again.');
  }, [currentUserId, followSaver, query]);

  const handleDeleteLime = useCallback(async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await limeService.deleteLime(deleteTarget.id);
      await limeResourceService.removeReel(query, deleteTarget.id);
      setDeleteTarget(null);
      resetPager();
    } catch (error: unknown) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete this Lime.');
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, deleting, query, resetPager]);

  const displayedLimes = limesList.filter((reel) => {
    if (reel.isDeleted === true || reel.status === 'deleted') return false;
    const reposterIds = (reel.repostedBy ?? []).map((reposter) => reposter.userId);
    const isOwner = Boolean(currentUserId && (currentUserId === reel.userId || reposterIds.includes(currentUserId)));
    if (reel.visibility === 'private' || reel.visibility === 'only_me') {
      if (!isOwner) return false;
    }
    if (reel.visibility === 'friends') {
      if (!isOwner && !friendUserIds.has(reel.userId) && !reposterIds.some((reposterId) => friendUserIds.has(reposterId))) return false;
    }
    return true;
  });

  // Trigger pagination earlier based on index lead time before reaching the end of feed
  useEffect(() => {
    if (displayedLimes.length > 0 && activeIndex >= displayedLimes.length - 4 && !isLoadingMore) {
      void loadMore();
    }
  }, [activeIndex, displayedLimes.length, isLoadingMore, loadMore]);

  // Warm posters around the active Lime in a directional bounded window
  useEffect(() => {
    if (displayedLimes.length === 0) return;
    void limeMediaPreloadService.prefetchFeedPosters(displayedLimes, Math.max(0, activeIndex - 1), 5);
  }, [activeIndex, displayedLimes]);

  useEffect(() => {
    if (appState !== 'active') {
      limeMediaPreloadService.cancel();
    }
  }, [appState]);

  const isRefreshingEmptyFeed = displayedLimes.length === 0
    && (resource?.status === 'hydrating' || resource?.status === 'refreshing');

  const commitSettledPagerIndex = useCallback((offsetY: number): void => {
    const maximumIndex = Math.max(0, displayedLimes.length - 1);
    const nextIndex = Math.min(maximumIndex, Math.max(0, Math.round(offsetY / viewportHeight)));
    setActiveIndex(nextIndex);
    setPagerScrolling(false);
  }, [displayedLimes.length, viewportHeight]);

  const settledIndexRef = useRef(activeIndex);
  settledIndexRef.current = activeIndex;
  // Rotating or resizing the window changes the page height; keep the same Lime on screen.
  useEffect(() => {
    if (settledIndexRef.current > 0) limesListRef.current?.scrollToOffset({ offset: settledIndexRef.current * viewportHeight, animated: false });
  }, [viewportHeight]);

  const handlePagerDragStart = useCallback((): void => {
    if (pagerSettleTimerRef.current) clearTimeout(pagerSettleTimerRef.current);
    pagerSettleTimerRef.current = null;
    setPagerScrolling(true);
  }, []);

  const handlePagerDragEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    const offsetY = event.nativeEvent.contentOffset.y;
    if (pagerSettleTimerRef.current) clearTimeout(pagerSettleTimerRef.current);
    pagerSettleTimerRef.current = setTimeout(() => {
      pagerSettleTimerRef.current = null;
      commitSettledPagerIndex(offsetY);
    }, 120);
  }, [commitSettledPagerIndex]);

  const handlePagerMomentumStart = useCallback((): void => {
    if (pagerSettleTimerRef.current) clearTimeout(pagerSettleTimerRef.current);
    pagerSettleTimerRef.current = null;
    setPagerScrolling(true);
  }, []);

  const handlePagerMomentumEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    if (pagerSettleTimerRef.current) clearTimeout(pagerSettleTimerRef.current);
    pagerSettleTimerRef.current = null;
    commitSettledPagerIndex(event.nativeEvent.contentOffset.y);
  }, [commitSettledPagerIndex]);

  useEffect(() => () => {
    if (pagerSettleTimerRef.current) clearTimeout(pagerSettleTimerRef.current);
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        {/* Only while this tab is focused: tabs stay mounted, and a mounted StatusBar overrides every other screen. */}
        {isScreenFocused ? <StatusBar barStyle="light-content" backgroundColor="#000000" /> : null}
        <LimesFeedSkeleton
          header={isSharedViewer ? 'sharedViewer' : 'feed'}
          onBackPress={isSharedViewer ? handleViewerBack : undefined}
        />
      </View>
    );
  }

  const emptyFeed = isRefreshingEmptyFeed ? (
    // The real top bar is already drawn over the list, so only the reel body is a placeholder.
    <LimesFeedSkeleton header="none" height={viewportHeight} />
  ) : (
    <View style={[styles.loadingScreen, styles.emptyFeed, { height: viewportHeight }]}>
      <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '800', marginTop: 12 }}>
        {resource?.status === 'error'
          ? 'Couldn’t load Limes'
          : 'No Limes yet'}
      </Text>
      <Text style={{ color: '#64748b', fontSize: 13, marginTop: 6, textAlign: 'center' }}>
        {resource?.status === 'error'
          ? 'Check your connection and try again.'
          : isRefreshingEmptyFeed
            ? 'Preparing the latest videos for this feed.'
          : activeCategory
            ? `No ${activeCategory} Limes yet.`
            : feedTab === 'following'
              ? 'Follow creators to see their Limes here.'
              : 'Be the first to post a Lime!'}
      </Text>
      {resource?.status === 'error' ? (
        <TouchableOpacity
          onPress={() => void refresh(true)}
          style={{ marginTop: 14, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: '#10b981' }}
        >
          <Text style={{ color: '#10b981', fontWeight: '700' }}>Try Again</Text>
        </TouchableOpacity>
      ) : null}
      {!isRefreshingEmptyFeed && (activeCategory || feedTab === 'following') ? (
        <TouchableOpacity
          onPress={activeCategory ? handleClearCategory : () => handleFeedTabChange('forYou')}
          style={{ marginTop: 14, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, borderWidth: 1, borderColor: '#10b981' }}
        >
          <Text style={{ color: '#10b981', fontWeight: '700' }}>Back to For You</Text>
        </TouchableOpacity>
      ) : null}
      {!isRefreshingEmptyFeed ? (
        <TouchableOpacity
          onPress={() => setIsCreateModalOpen(true)}
          style={{ marginTop: 16, backgroundColor: '#10b981', paddingHorizontal: 24, paddingVertical: 12, borderRadius: 24 }}
        >
          <Text style={{ color: '#fff', fontWeight: '800' }}>Create a Lime</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container} onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}>
      {isScreenFocused ? <StatusBar barStyle="light-content" backgroundColor="#000000" /> : null}

      {/* Top Header Overlay */}
      <SafeAreaView style={styles.topHeader} edges={['top', 'left', 'right']}>
        {/* Keeps the tabs readable over bright videos and captions burned into the picture */}
        <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.6)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0)']} style={styles.topShade} />
        {isSharedViewer ? (
          <>
            <TouchableOpacity
              onPress={handleViewerBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={styles.viewerBackButton}
            >
              <ChevronLeft size={25} color="#ffffff" />
            </TouchableOpacity>
            <View style={styles.viewerTitleContainer}>
              <Text style={styles.viewerTitle}>Limes</Text>
              <Text style={styles.viewerSubtitle}>Swipe for more</Text>
            </View>
            <View style={styles.viewerHeaderSpacer} />
          </>
        ) : (
          <>
        <View style={styles.tabToggleRow}>
          <TouchableOpacity
            onPress={() => handleFeedTabChange('forYou')}
            style={styles.tabBtn}
            hitSlop={8}
            activeOpacity={0.65}
            accessibilityRole="tab"
            accessibilityState={{ selected: feedTab === 'forYou' && !activeCategory }}
          >
            <Text style={[styles.tabText, feedTab === 'forYou' && !activeCategory && styles.activeTabText]}>
              For You
            </Text>
            {feedTab === 'forYou' && !activeCategory && <View style={styles.activeTabIndicator} />}
          </TouchableOpacity>

          <View style={styles.tabDivider} />

          <TouchableOpacity
            onPress={() => handleFeedTabChange('following')}
            style={styles.tabBtn}
            hitSlop={8}
            activeOpacity={0.65}
            accessibilityRole="tab"
            accessibilityState={{ selected: feedTab === 'following' }}
          >
            <Text style={[styles.tabText, feedTab === 'following' && styles.activeTabText]}>
              Following
            </Text>
            {feedTab === 'following' && <View style={styles.activeTabIndicator} />}
          </TouchableOpacity>

          {activeCategory ? (
            <>
              <View style={styles.tabDivider} />
              <TouchableOpacity
                onPress={handleClearCategory}
                style={[styles.tabBtn, { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 }]}
              >
                <Text numberOfLines={1} style={[styles.tabText, styles.activeTabText, { flexShrink: 1 }]}>{activeCategory}</Text>
                <Text style={{ color: '#10b981', fontSize: 16, fontWeight: '800', marginTop: -2 }}>×</Text>
              </TouchableOpacity>
            </>
          ) : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TouchableOpacity
            onPress={() => setCategorySheetVisible(true)}
            style={[
              styles.iconHeaderBtn,
              categorySheetVisible && { backgroundColor: 'rgba(16,185,129,0.2)', borderColor: '#10b981' },
            ]}
            activeOpacity={0.7}
          >
            <Compass size={18} color="#ffffff" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setIsCreateModalOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Create a Lime"
            style={styles.createButton}
            activeOpacity={0.8}
          >
            <Plus size={16} color="#ffffff" />
            {showCreateLabel ? <Text style={styles.createButtonText}>Create</Text> : null}
          </TouchableOpacity>
        </View>
          </>
        )}
      </SafeAreaView>

      <LimeCategorySheet
        visible={categorySheetVisible}
        selectedCategory={activeCategory}
        onSelect={handleSelectCategory}
        onClear={handleClearCategory}
        onClose={() => setCategorySheetVisible(false)}
      />

      {/* Vertical Reel Pager */}
      <FlatList
        key={`${feedTab}:${activeCategory ?? 'all'}`}
        ref={limesListRef}
        data={displayedLimes}
        keyExtractor={(item) => item.id}
        pagingEnabled
        disableIntervalMomentum
        showsVerticalScrollIndicator={false}
        snapToInterval={viewportHeight}
        scrollEnabled={!seeking}
        snapToAlignment="start"
        decelerationRate="fast"
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={3}
        removeClippedSubviews={false}
        getItemLayout={(_, index) => ({
          length: viewportHeight,
          offset: viewportHeight * index,
          index,
        })}
        onScrollBeginDrag={handlePagerDragStart}
        onScrollEndDrag={handlePagerDragEnd}
        onMomentumScrollBegin={handlePagerMomentumStart}
        onMomentumScrollEnd={handlePagerMomentumEnd}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor="#10b981"
            colors={['#10b981']}
          />
        }
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.3}
        ListEmptyComponent={emptyFeed}
        ListFooterComponent={
          isLoadingMore ? (
            <View style={[styles.loadMoreFooter, { height: viewportHeight }]}>
              <ActivityIndicator size="large" color="#10b981" />
              <Text style={{ color: '#64748b', marginTop: 12, fontSize: 13 }}>Loading more…</Text>
            </View>
          ) : null
        }
        renderItem={({ item, index }) => (
          <ReelItem
            height={viewportHeight}
            playbackSpeed={playbackSpeed}
            onPlaybackSpeedChange={setPlaybackSpeed}
            onSeekingChange={setSeeking}
            reel={item}
            isActive={playbackAllowed && !pagerScrolling && index === activeIndex}
            // The next Lime (and on iOS the previous one) is loaded paused, so it is buffered before the swipe lands.
            // It stays mounted while the pager scrolls; unmounting it mid-swipe threw the buffer away.
            shouldLoadVideo={playbackAllowed && (
              index === activeIndex
              || (preloadAdjacentVideos && (index === activeIndex + 1 || (Platform.OS !== 'android' && index === activeIndex - 1)))
            )}
            muted={muted}
            isRepostedInitial={
              userRepostedReelIds.has(item.id) ||
              item.repostedByViewer === true ||
              (Boolean(item.isRepost) && item.userId === currentUserId)
            }
            isFollowing={
              item.authorUserId !== currentUserId && followingUserIds.has(item.authorUserId)
            }
            isOwnReel={item.userId === currentUserId}
            isOwnAuthor={item.authorUserId === currentUserId}
            onToggleMute={() => setMuted((prev) => !prev)}
            onCommentPress={() => setCommentReelId(item.id)}
            currentUserId={currentUserId}
            onLikeUpdate={(reelId, liked, count) => {
              void limeResourceService.patchReel(query, reelId, (reel) => ({
                ...reel,
                likes: liked
                  ? Array.from(new Set([...(reel.likes || []), currentUserId]))
                  : (reel.likes || []).filter((userId) => userId !== currentUserId),
                stats: {
                  likes: count,
                  comments: reel.stats?.comments ?? 0,
                  shares: reel.stats?.shares ?? 0,
                  reposts: reel.stats?.reposts ?? 0,
                },
              }));
            }}
            onToggleRepost={(reelId, reposted) => {
              void limeResourceService.patchRepostMarker(query, reelId, reposted);
              void limeResourceService.patchReel(query, reelId, (reel) => ({
                ...reel,
                repostedBy: currentUserId ? withViewerReposter(reel.repostedBy ?? [], currentUserId, reposted) : reel.repostedBy,
                stats: {
                  likes: reel.stats?.likes ?? 0,
                  comments: reel.stats?.comments ?? 0,
                  shares: reel.stats?.shares ?? 0,
                  reposts: reposted
                    ? (reel.stats?.reposts ?? 0) + 1
                    : Math.max(0, (reel.stats?.reposts ?? 0) - 1),
                },
              }));
              if (reposted && currentUserId) {
                void authService.getUserProfileIfAvailable(currentUserId).then((profile) => {
                  if (!profile) return;
                  void limeResourceService.patchReel(query, reelId, (reel) => ({
                    ...reel,
                    repostedBy: withViewerProfile(reel.repostedBy ?? [], currentUserId, profile),
                  }));
                }).catch((error: unknown) => {
                  console.error('[onToggleRepost] Error:', error);
                });
              }
            }}
            onFollowToggle={handleFollowToggle}
            onProfilePress={(userName) => {
              router.push({ pathname: '/profile/[username]', params: { username: userName } });
            }}
            onReport={(reelId, reportedUserId, reportType) =>
              setReportTarget({ reelId, reportedUserId, reportType })
            }
            onEditRequest={(reelToEdit) => {
              setEditingReel(reelToEdit);
              setEditLimeVisible(true);
            }}
            onDeleteRequest={(reel) => {
              setDeleteError(null);
              setDeleteTarget(reel);
            }}
            onDeleted={(deletedReelId) => {
              void limeResourceService.removeReel(query, deletedReelId);
              resetPager();
            }}
          />
        )}
      />

      {/* Create Lime Modal */}
      {isCreateModalOpen ? (
        <CreateLimeModal
          isOpen={isCreateModalOpen}
          initialShowDrafts={openLimeComposerOnDrafts}
          onClose={() => {
            setIsCreateModalOpen(false);
            setOpenLimeComposerOnDrafts(false);
          }}
          onSuccess={() => {
            setIsCreateModalOpen(false);
            setOpenLimeComposerOnDrafts(false);
            void refresh(true);
          }}
        />
      ) : null}

      {/* Edit Lime Modal */}
      {editingReel ? (
        <EditLimeModal
          visible={editLimeVisible}
          reel={editingReel}
          onClose={() => {
            setEditLimeVisible(false);
            setEditingReel(null);
          }}
          onSaved={(updatedReel) => {
            void limeResourceService.applyEdit(currentUserId, updatedReel);
            setEditLimeVisible(false);
            setEditingReel(null);
          }}
        />
      ) : null}

      {/* Comments Modal */}
      {commentReelId ? (() => {
        const targetReel = displayedLimes.find((r) => r.id === commentReelId) || limesList.find((r) => r.id === commentReelId);
        if (!targetReel) return null;
        return (
          <CommentsModal
            post={reelToPostItem(targetReel)}
            userId={currentUserId}
            onClose={() => setCommentReelId(null)}
            onPostUpdate={(updatedPost) => {
              void limeResourceService.patchReel(query, commentReelId, (reel) => ({
                ...reel,
                stats: {
                  likes: reel.stats?.likes ?? 0,
                  comments: updatedPost.stats?.comments ?? reel.stats?.comments ?? 0,
                  shares: reel.stats?.shares ?? 0,
                  reposts: reel.stats?.reposts ?? 0,
                },
              }));
            }}
          />
        );
      })() : null}

      {/* Report Modal */}
      {reportTarget ? (
        <ReportLimeModal
          visible={Boolean(reportTarget)}
          reelId={reportTarget.reelId}
          reportedUserId={reportTarget.reportedUserId}
          reportType={reportTarget.reportType}
          onClose={() => setReportTarget(null)}
        />
      ) : null}

      <CustomModal
        visible={Boolean(deleteTarget)}
        type="danger"
        title="Delete this Lime?"
        message={deleteError || 'This permanently removes the Lime and its repost markers. This cannot be undone.'}
        confirmText="Delete Lime"
        cancelText="Keep Lime"
        isLoading={deleting}
        onConfirm={() => void handleDeleteLime()}
        onClose={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
      />
    </View>
  );
}

/* ─────────────────────────────────────────────────────────────────── */
/* Video Player — isolated & rock solid like Feed Post videos          */
/* ─────────────────────────────────────────────────────────────────── */
type ReelVideoPlayerHandle = {
  beginHold: () => void;
  endHold: () => void;
  retry: () => Promise<void>;
};

type FullscreenButtonFrame = {
  top: number;
  right: number;
};

type PlaybackSurfaceState = 'preparing' | 'decoded' | 'retrying' | 'error';
type PlaybackSurfaceMode = 'inline' | 'fullscreen';
// How long the poster stays up after a player starts preparing. Testers saw a ~2 s wait before each Lime played with
// the old 900 ms / 3.5 s holds, so keep only enough to hide the surface swap.
const POSTER_REVEAL_HOLD_MS = 150;
const LEGACY_POSTER_REVEAL_HOLD_MS = 500;

type ReelVideoPlayerProps = {
  url: string;
  isActive: boolean;
  muted: boolean;
  paused: boolean;
  speed: PlaybackSpeed;
  onSeekingChange?: (seeking: boolean) => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  isFullscreen: boolean;
  fullscreenButtonFrame: FullscreenButtonFrame;
  posterUrl?: string;
  posterRevealHoldMs: number;
  onPosterError: () => void;
  onExitFullscreen: () => void;
  onTogglePaused: () => void;
  /** Called once each time this Lime becomes active and has played for a second (counts a view). */
  onWatched?: () => void;
  /** The video failed to load, for example because its signed link expired. */
  onPlaybackError?: () => void;
  /** The 'Video unavailable' message appeared or went away. */
  onErrorVisibleChange?: (visible: boolean) => void;
  /** Width divided by height of the picture. */
  aspect: number;
  onPosterLoad: (event: ImageLoadEventData) => void;
};

const ReelVideoPlayer = forwardRef<ReelVideoPlayerHandle, ReelVideoPlayerProps>(function ReelVideoPlayer(
  {
    url,
    isActive,
    muted,
    paused,
    speed,
    onSpeedChange,
    onSeekingChange,
    isFullscreen,
    fullscreenButtonFrame,
    posterUrl,
    posterRevealHoldMs,
    onPosterError,
    onExitFullscreen,
    onTogglePaused,
    onWatched,
    onPlaybackError,
    onErrorVisibleChange,
    aspect,
    onPosterLoad,
  },
  ref,
) {
  const safeUrl = url && url.length > 4 ? ensureMediaUrl(url) : undefined;
  const surfaceMode: PlaybackSurfaceMode = isFullscreen ? 'fullscreen' : 'inline';
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [surfaceState, setSurfaceState] = useState<PlaybackSurfaceState>('preparing');
  const [surfaceGeneration, setSurfaceGeneration] = useState(1);
  const [decodedSurfaceMode, setDecodedSurfaceMode] = useState<PlaybackSurfaceMode | null>(null);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const surfaceGenerationRef = useRef(1);
  const surfacePreparedAtRef = useRef(Date.now());
  const previousFullscreenRef = useRef(isFullscreen);
  const previousSafeUrlRef = useRef(safeUrl);
  const automaticRetryCountRef = useRef(0);
  const lastObservedTimeRef = useRef(0);
  const lastPlaybackProgressAtRef = useRef(Date.now());
  const frameRevealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const player = useVideoPlayer(safeUrl ?? null, (p) => {
    if (Platform.OS === 'android') {
      p.bufferOptions = { preferredForwardBufferDuration: 3, minBufferForPlayback: 0.5, maxBufferBytes: 4 * 1024 * 1024, prioritizeTimeOverSizeThreshold: false };
    }
    p.loop = true;
    p.muted = muted;
  });

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'error') {
      setSurfaceState('error');
      setPlaybackError(error?.message || 'This video could not be played.');
      onPlaybackError?.();
    }
  });

  const onErrorVisibleChangeRef = useRef(onErrorVisibleChange);
  onErrorVisibleChangeRef.current = onErrorVisibleChange;
  useEffect(() => {
    onErrorVisibleChangeRef.current?.(Boolean(playbackError));
  }, [playbackError]);

  const { session, snapshot, refresh, isPlaybackActive } = usePlaybackInteraction(player, isActive, speed);
  const previousPlaybackActiveRef = useRef(isPlaybackActive);
  // A view is one second of actual playback while this Lime is active; loops in the same sitting add nothing.
  const onWatchedRef = useRef(onWatched);
  onWatchedRef.current = onWatched;
  const watchReportedRef = useRef(false);
  useEffect(() => {
    if (!isActive) watchReportedRef.current = false;
  }, [isActive]);
  useEffect(() => {
    if (!isPlaybackActive || paused || watchReportedRef.current) return;
    let played = 0;
    let lastTime = Number.isFinite(player.currentTime) ? player.currentTime : 0;
    const timer = setInterval(() => {
      const currentTime = Number.isFinite(player.currentTime) ? player.currentTime : 0;
      const step = currentTime - lastTime;
      // Seeks and loop restarts give large or negative steps; only normal playback adds up.
      if (step > 0 && step < 1.5) played += step;
      lastTime = currentTime;
      if (played >= 1 && !watchReportedRef.current) {
        watchReportedRef.current = true;
        clearInterval(timer);
        onWatchedRef.current?.();
      }
    }, 250);
    return () => clearInterval(timer);
  }, [isPlaybackActive, paused, player]);

  const beginSurfacePreparation = useCallback((nextState: Extract<PlaybackSurfaceState, 'preparing' | 'retrying'>): void => {
    if (frameRevealTimerRef.current) clearTimeout(frameRevealTimerRef.current);
    frameRevealTimerRef.current = null;
    const nextGeneration = surfaceGenerationRef.current + 1;
    surfaceGenerationRef.current = nextGeneration;
    surfacePreparedAtRef.current = Date.now();
    setSurfaceGeneration(nextGeneration);
    setSurfaceState(nextState);
  }, []);

  const handleDecodedFrame = useCallback((decodedGeneration: number, decodedMode: PlaybackSurfaceMode) => {
    const revealDecodedSurface = (): void => {
      if (decodedGeneration !== surfaceGenerationRef.current) return;
      frameRevealTimerRef.current = null;
      setDecodedSurfaceMode(decodedMode);
      setSurfaceState('decoded');
      setPlaybackError(null);
      automaticRetryCountRef.current = 0;
      lastPlaybackProgressAtRef.current = Date.now();
    };
    if (decodedGeneration !== surfaceGenerationRef.current) return;
    const remainingPosterHold = Math.max(
      0,
      posterRevealHoldMs - (Date.now() - surfacePreparedAtRef.current),
    );
    if (frameRevealTimerRef.current) clearTimeout(frameRevealTimerRef.current);
    if (remainingPosterHold === 0) {
      revealDecodedSurface();
      return;
    }
    frameRevealTimerRef.current = setTimeout(revealDecodedSurface, remainingPosterHold);
  }, [posterRevealHoldMs]);

  useEventListener(player, 'playToEnd', () => {
    if (!isPlaybackActive || paused) return;
    surfacePreparedAtRef.current = Date.now();
    setSurfaceState('preparing');
    handleDecodedFrame(surfaceGenerationRef.current, surfaceMode);
  });

  useEffect(() => () => {
    if (frameRevealTimerRef.current) clearTimeout(frameRevealTimerRef.current);
  }, []);

  const reloadSource = useCallback(async (): Promise<void> => {
    if (!safeUrl) {
      setSurfaceState('error');
      setPlaybackError('This video does not have a valid source.');
      return;
    }
    const savedTime = Number.isFinite(player.currentTime) ? player.currentTime : 0;
    const shouldResume = isPlaybackActive && !paused;
    setPlaybackError(null);
    beginSurfacePreparation('retrying');
    try {
      await player.replaceAsync(safeUrl);
      player.currentTime = savedTime;
      player.loop = true;
      player.muted = muted;
      player.playbackRate = speed;
      if (shouldResume) player.play();
    } catch (error: unknown) {
      setSurfaceState('error');
      setPlaybackError(error instanceof Error ? error.message : 'This video could not be played.');
    }
  }, [beginSurfacePreparation, isPlaybackActive, muted, paused, player, safeUrl, speed]);

  useEffect(() => {
    try {
      player.muted = muted;
    } catch {
      // ignore
    }
  }, [player, muted]);

  useEffect(() => {
    try {
      if (isPlaybackActive && !paused && safeUrl) {
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // ignore
    }
  }, [player, isPlaybackActive, paused, safeUrl]);

  useEffect(() => {
    if (previousFullscreenRef.current === isFullscreen) return;
    previousFullscreenRef.current = isFullscreen;
    beginSurfacePreparation('preparing');
  }, [beginSurfacePreparation, isFullscreen]);

  useEffect(() => {
    const wasPlaybackActive = previousPlaybackActiveRef.current;
    previousPlaybackActiveRef.current = isPlaybackActive;
    if (!wasPlaybackActive && isPlaybackActive) beginSurfacePreparation('preparing');
  }, [beginSurfacePreparation, isPlaybackActive]);

  useEffect(() => {
    if (!isFullscreen) return;
    const backSubscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onExitFullscreen();
      return true;
    });
    return () => backSubscription.remove();
  }, [isFullscreen, onExitFullscreen]);

  useEffect(() => {
    if (previousSafeUrlRef.current === safeUrl) return;
    previousSafeUrlRef.current = safeUrl;
    automaticRetryCountRef.current = 0;
    lastObservedTimeRef.current = 0;
    lastPlaybackProgressAtRef.current = Date.now();
    setPlaybackError(null);
    beginSurfacePreparation('preparing');
  }, [beginSurfacePreparation, safeUrl]);

  useEffect(() => {
    if (!isPlaybackActive || paused || !safeUrl || playbackError) return;
    lastObservedTimeRef.current = Number.isFinite(player.currentTime) ? player.currentTime : 0;
    lastPlaybackProgressAtRef.current = Date.now();
    if (surfaceState !== 'decoded') surfacePreparedAtRef.current = Date.now();
    const watchdog = setInterval(() => {
      const now = Date.now();
      const currentTime = Number.isFinite(player.currentTime) ? player.currentTime : 0;
      if (Math.abs(currentTime - lastObservedTimeRef.current) >= 0.15) {
        lastObservedTimeRef.current = currentTime;
        lastPlaybackProgressAtRef.current = now;
      }
      const firstFrameTimedOut = surfaceState !== 'decoded'
        && now - surfacePreparedAtRef.current >= 5_000;
      const playbackTimedOut = surfaceState === 'decoded'
        && now - lastPlaybackProgressAtRef.current >= 5_000;
      if (!firstFrameTimedOut && !playbackTimedOut) return;
      if (automaticRetryCountRef.current === 0) {
        automaticRetryCountRef.current = 1;
        lastPlaybackProgressAtRef.current = now;
        void reloadSource();
        return;
      }
      setSurfaceState('error');
      setPlaybackError(surfaceState === 'decoded'
        ? 'Playback stopped responding.'
        : 'The first video frame did not load.');
    }, 1_000);
    return () => clearInterval(watchdog);
  }, [isPlaybackActive, paused, playbackError, player, reloadSource, safeUrl, surfaceState]);


  useImperativeHandle(ref, () => ({
    beginHold: () => { session.beginHold(); refresh(); },
    endHold: () => { session.endHold(); refresh(); },
    retry: async () => {
      automaticRetryCountRef.current = 0;
      lastPlaybackProgressAtRef.current = Date.now();
      await reloadSource();
    },
  }), [refresh, reloadSource, session]);

  const handleRetryPlayback = useCallback(() => {
    automaticRetryCountRef.current = 0;
    lastPlaybackProgressAtRef.current = Date.now();
    void reloadSource();
  }, [reloadSource]);

  const showPoster = surfaceState !== 'decoded' || decodedSurfaceMode !== surfaceMode;
  const videoFit = getLimeVideoFrame(windowWidth, windowHeight, aspect).fit;

  if (isFullscreen) {
    return (
      <Modal
        visible
        animationType="fade"
        presentationStyle="overFullScreen"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={onExitFullscreen}
      >
        <StatusBar hidden />
        <View style={styles.fullscreenContainer}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={paused ? 'Play fullscreen Lime' : 'Pause fullscreen Lime'}
            onPress={onTogglePaused}
            style={StyleSheet.absoluteFill}
          >
            {safeUrl ? (
              <VideoView
                key={`fullscreen:${surfaceGeneration}`}
                player={player}
                style={StyleSheet.absoluteFill}
                nativeControls={false}
                contentFit={videoFit}
                surfaceType="textureView"
                fullscreenOptions={{ enable: false }}
                useExoShutter={false}
                onFirstFrameRender={() => handleDecodedFrame(surfaceGeneration, 'fullscreen')}
              />
            ) : null}
          </Pressable>

          {showPoster ? (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <LimeVisualPlaceholder isLoading />
              {posterUrl ? (
                <Image
                  source={{ uri: posterUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit={videoFit}
                  cachePolicy="memory-disk"
                  onLoad={onPosterLoad}
                  onError={onPosterError}
                />
              ) : null}
            </View>
          ) : null}

          {playbackError ? (
            <View style={styles.playbackErrorOverlay}>
              <Text style={styles.playbackErrorTitle}>Video unavailable</Text>
              <Text style={styles.playbackErrorMessage} numberOfLines={2}>{playbackError}</Text>
              <TouchableOpacity
                onPress={handleRetryPlayback}
                accessibilityRole="button"
                accessibilityLabel="Retry Lime video"
                style={styles.playbackRetryButton}
              >
                <Text style={styles.playbackRetryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <TouchableOpacity
            onPress={onExitFullscreen}
            accessibilityRole="button"
            accessibilityLabel="Exit Lime fullscreen"
            activeOpacity={0.72}
            style={[
              styles.fullscreenExitButton,
              { top: fullscreenButtonFrame.top, right: fullscreenButtonFrame.right },
            ]}
          >
            <Minimize2 size={24} color="#ffffff" />
          </TouchableOpacity>
        </View>
      </Modal>
    );
  }

  return (
    <>
    <View style={styles.videoPlayer}>
      {safeUrl ? (
        <VideoView
          key={`inline:${surfaceGeneration}`}
          player={player}
          style={{ width: '100%', height: '100%' }}
          nativeControls={false}
          contentFit={videoFit}
          surfaceType="textureView"
          fullscreenOptions={{ enable: false }}
          useExoShutter={false}
          onFirstFrameRender={() => handleDecodedFrame(surfaceGeneration, 'inline')}
        />
      ) : (
        <View style={{ flex: 1, backgroundColor: '#0a0a0a', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 32, marginBottom: 8 }}>🎬</Text>
          <Text style={{ color: '#64748b', fontSize: 13, fontWeight: '600' }}>No video</Text>
        </View>
      )}
      {showPoster ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <LimeVisualPlaceholder isLoading={isActive} />
          {posterUrl ? (
            <Image
              source={{ uri: posterUrl }}
              style={StyleSheet.absoluteFill}
              contentFit={videoFit}
              cachePolicy="memory-disk"
              onLoad={onPosterLoad}
              onError={onPosterError}
            />
          ) : null}
          {isActive && !playbackError ? (
            <View style={styles.videoBufferingOverlay} pointerEvents="none">
              <ActivityIndicator size="large" color="#10b981" />
            </View>
          ) : null}
        </View>
      ) : null}
      {playbackError ? (
        <View style={styles.playbackErrorOverlay}>
          <Text style={styles.playbackErrorTitle}>Video unavailable</Text>
          <Text style={styles.playbackErrorMessage} numberOfLines={2}>{playbackError}</Text>
          <TouchableOpacity
            onPress={handleRetryPlayback}
            accessibilityRole="button"
            accessibilityLabel="Retry Lime video"
            style={styles.playbackRetryButton}
          >
            <Text style={styles.playbackRetryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
    <PlaybackSeekBar session={session} snapshot={snapshot} onChange={refresh} onSeekingChange={onSeekingChange} touchHeight={LIME_SEEK_STRIP} />
    {snapshot.holding ? <View pointerEvents="none" style={{ position: 'absolute', top: 92, alignSelf: 'center', zIndex: 122, backgroundColor: '#000b', padding: 10, borderRadius: 18 }}><Text style={{ color: '#fff' }}>2× Speed</Text></View> : null}
    </>
  );
});

type LimeCaptionProps = {
  caption: string;
  onProfilePress: (userName: string) => void;
};

function LimeCaption({ caption, onProfilePress }: LimeCaptionProps) {
  const [expanded, setExpanded] = useState(false);
  const parts = caption.split(/(https?:\/\/[^\s]+|www\.[^\s]+|@[a-zA-Z0-9._]+)/g);
  return (
    <Text style={styles.caption} numberOfLines={expanded ? 8 : 2} onPress={() => setExpanded((wasExpanded) => !wasExpanded)}>
      {parts.map((part, index) => {
        if (part.startsWith('@')) {
          return <Text key={`${part}-${index}`} style={styles.captionLink} onPress={() => onProfilePress(part.slice(1))}>{part}</Text>;
        }
        if (part.startsWith('http://') || part.startsWith('https://') || part.startsWith('www.')) {
          const url = part.startsWith('www.') ? `https://${part}` : part;
          return <Text key={`${part}-${index}`} style={styles.captionLink} onPress={() => void Linking.openURL(url)}>{part}</Text>;
        }
        return <Text key={`${part}-${index}`}>{part}</Text>;
      })}
    </Text>
  );
}

/* ─────────────────────────────────────────────────────────────────── */
/* ReelItem — core reel card with full feature set                     */
/* ─────────────────────────────────────────────────────────────────── */
export type ReelItemProps = {
  height?: number;
  playbackSpeed?: PlaybackSpeed;
  onPlaybackSpeedChange?: (speed: PlaybackSpeed) => void;
  onSeekingChange?: (seeking: boolean) => void;
  reel: Reel;
  isActive: boolean;
  shouldLoadVideo: boolean;
  muted: boolean;
  currentUserId: string;
  isRepostedInitial: boolean;
  isFollowing: boolean;
  isOwnReel: boolean;
  isOwnAuthor: boolean;
  onToggleMute: () => void;
  onCommentPress: () => void;
  /** Called once a like change is confirmed, with the settled count. */
  onLikeUpdate: (reelId: string, liked: boolean, count: number) => void;
  onToggleRepost: (reelId: string, reposted: boolean) => void;
  onFollowToggle: (userId: string, currentlyFollowing: boolean) => void;
  onProfilePress: (userName: string) => void;
  onReport: (reelId: string, reportedUserId: string, reportType: 'lime' | 'user') => void;
  onEditRequest?: (reel: Reel) => void;
  onDeleteRequest: (reel: Reel) => void;
  onDeleted?: (reelId: string) => void;
};

export function ReelItem({
  height = SCREEN_HEIGHT,
  playbackSpeed,
  onPlaybackSpeedChange,
  onSeekingChange,
  reel,
  isActive,
  shouldLoadVideo,
  muted,
  currentUserId,
  isRepostedInitial,
  isFollowing,
  isOwnReel,
  isOwnAuthor,
  onToggleMute,
  onCommentPress,
  onLikeUpdate,
  onToggleRepost,
  onFollowToggle,
  onProfilePress,
  onReport,
  onEditRequest,
  onDeleteRequest,
  onDeleted,
}: ReelItemProps) {
  const [paused, setPaused] = useState(false);
  const likedByMe = Array.isArray(reel.likes) && currentUserId ? reel.likes.includes(currentUserId) : false;
  // Rapid taps stay consistent: one request at a time; the cached Lime is updated once it settles.
  const { liked: isLiked, count: likeCount, toggle: toggleLike, like: likeOnce } = useLikeSync({
    liked: likedByMe,
    count: reel.stats?.likes ?? 0,
    send: async (liked) => {
      if (currentUserId) await limeService.toggleLike(reel.id, currentUserId, liked);
      return { liked, likeCount: null };
    },
    onSettled: ({ liked, count }) => onLikeUpdate(reel.id, liked, count),
    onError: (error) => console.error('[Limes.toggleLike] Error:', error),
  });
  const repostInFlightRef = useRef(false);
  const [isReposted, setIsReposted] = useState(isRepostedInitial);
  const [repostCount, setRepostCount] = useState(reel.stats?.reposts ?? reel.repostedBy?.length ?? (reel.reposts?.length ?? 0));
  const [shareCount, setShareCount] = useState(reel.stats?.shares ?? 0);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [shareSheetVisible, setShareSheetVisible] = useState(false);
  const [preparedThumbnailUrl, setPreparedThumbnailUrl] = useState(
    reel.thumbnailUrl || reel.media.thumbnailUrl || ''
  );
  // Limes audit: the video plays from a 10-minute signed link. Get a fresh one when this Lime becomes active with a
  // link about to expire, or when the video fails to load (one retry per failure, so a broken file doesn't loop).
  const [playUrl, setPlayUrl] = useState(reel.media.typeUrl);
  const playReelRef = useRef(reel);
  playReelRef.current = reel;
  const retriedLinkRef = useRef('');
  useEffect(() => {
    setPlayUrl(reel.media.typeUrl);
  }, [reel.id, reel.media.typeUrl]);
  const refreshPlayUrl = useCallback(async (force: boolean) => {
    const fresh = await limeMediaLinkService.signOne(playReelRef.current, force);
    if (fresh.media.typeUrl) setPlayUrl(fresh.media.typeUrl);
  }, []);
  useEffect(() => {
    // Re-signs only when the cached link is close to expiring; otherwise this keeps the current link.
    if (isActive) void refreshPlayUrl(false);
  }, [isActive, refreshPlayUrl]);
  const handlePlaybackError = useCallback(() => {
    if (retriedLinkRef.current === playUrl) return;
    retriedLinkRef.current = playUrl;
    void refreshPlayUrl(true);
  }, [playUrl, refreshPlayUrl]);
  const [posterFailed, setPosterFailed] = useState(false);
  const { width: windowWidth } = useWindowDimensions();
  // Phone videos can report their size before rotation, so the shape comes from the cover picture.
  const [aspect, setAspect] = useState(() => limeAspects.get(reel.id) ?? DEFAULT_LIME_ASPECT);
  const handlePosterLoad = useCallback((event: ImageLoadEventData) => {
    const { width, height: posterHeight } = event.source;
    if (!width || !posterHeight) return;
    limeAspects.set(reel.id, width / posterHeight);
    setAspect(width / posterHeight);
  }, [reel.id]);
  const videoFrame = getLimeVideoFrame(windowWidth, height, aspect);
  const [hasPlaybackError, setHasPlaybackError] = useState(false);
  const insets = useSafeAreaInsets();
  const rail = getLimeRailLayout(height, insets.top);
  const railStyle: ViewStyle = { gap: rail.gap, height: rail.height, width: rail.width, flexWrap: rail.columns > 1 ? 'wrap' : 'nowrap', right: 8 + insets.right };
  const [isFullscreen, setIsFullscreen] = useState(false);
  const fullscreenButtonFrame: FullscreenButtonFrame = { top: insets.top + 12, right: insets.right + 16 };

  useEffect(() => {
    setPosterFailed(false);
    setPreparedThumbnailUrl(reel.thumbnailUrl || reel.media.thumbnailUrl || '');
  }, [reel.media.typeUrl, reel.thumbnailUrl, reel.media.thumbnailUrl]);
  const [localSpeed, setLocalSpeed] = useState<PlaybackSpeed>(1);
  const heldRef = useRef(false);
  const touchOrigin = useRef({ x: 0, y: 0 });
  const [showReposters, setShowReposters] = useState(false);
  const videoPlayerRef = useRef<ReelVideoPlayerHandle>(null);
  const viewerReposted = isReposted
    || reel.repostedByViewer === true
    || Boolean(currentUserId && reel.repostedBy?.some((reposter) => reposter.userId === currentUserId));
  // Local copy so the viewer's own bubble appears/disappears the moment they tap repost (like Instagram).
  const [reposterList, setReposterList] = useState<LimeReposter[]>(reel.repostedBy ?? []);
  useEffect(() => {
    setReposterList(reel.repostedBy ?? []);
  }, [reel.repostedBy]);
  const orderedReposters = useMemo(() => {
    const reposters = [...reposterList];
    if (!currentUserId) return reposters;
    return reposters.sort((firstReposter, secondReposter) => {
      if (firstReposter.userId === currentUserId) return -1;
      if (secondReposter.userId === currentUserId) return 1;
      return 0;
    });
  }, [currentUserId, reposterList]);
  const visibleReposters = orderedReposters.slice(0, 3);
  // With no profiles to show, the count bubble already carries the number, so no extra +N.
  // Like the web: bubbles for up to three reposters, then +N for the rest of the list.
  const hiddenReposterCount = visibleReposters.length > 0 ? Math.max(0, Math.max(repostCount, orderedReposters.length) - visibleReposters.length) : 0;
  const reposterAccessibilityLabel = viewerReposted
    ? `You reposted this Lime.${repostCount > 1 ? ` ${repostCount - 1} other ${repostCount === 2 ? 'person' : 'people'} reposted it.` : ''}`
    : `${repostCount} ${repostCount === 1 ? 'person' : 'people'} reposted this Lime.`;

  useEffect(() => {
    setIsReposted(isRepostedInitial);
  }, [isRepostedInitial]);

  // Close options menu when reel is no longer active
  useEffect(() => {
    if (!isActive) {
      setShowOptionsMenu(false);
      setShowReposters(false);
      setIsFullscreen(false);
    }
  }, [isActive]);

  const heartRef = useRef<PlayfulFloatingHeartRef>(null);

  const lastTapRef = useRef<number | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /** Double-tap only ever likes. */
  const triggerLike = useCallback(() => {
    if (currentUserId) likeOnce();
    heartRef.current?.trigger();
  }, [currentUserId, likeOnce]);

  const toggleLikeButton = useCallback(() => {
    if (!currentUserId) return;
    if (!isLiked) heartRef.current?.trigger();
    toggleLike();
  }, [currentUserId, isLiked, toggleLike]);

  /** Adds or removes the viewer's profile bubble in the 'Reposted by' row. */
  const updateViewerReposter = useCallback((reposted: boolean) => {
    if (!currentUserId) return;
    setReposterList((list) => withViewerReposter(list, currentUserId, reposted));
    if (!reposted) return;
    void authService.getUserProfileIfAvailable(currentUserId).then((profile) => {
      if (profile) setReposterList((list) => withViewerProfile(list, currentUserId, profile));
    }).catch((error: unknown) => {
      console.error('[updateViewerReposter] Error:', error);
    });
  }, [currentUserId]);

  const toggleRepostButton = useCallback(async () => {
    // One repost change at a time: a second tap mid-request used to fail ("already reposted") and flip the card back.
    if (!currentUserId || repostInFlightRef.current) return;
    repostInFlightRef.current = true;
    const nextReposted = !isReposted;
    setIsReposted(nextReposted);
    setRepostCount((c) => Math.max(0, c + (nextReposted ? 1 : -1)));
    updateViewerReposter(nextReposted);
    onToggleRepost(reel.id, nextReposted);
    try {
      if (nextReposted) {
        await limeService.repostLime(reel.id, currentUserId);
      } else {
        await limeService.removeLimeRepost(reel.id, currentUserId);
      }
    } catch (err) {
      console.error('[Limes] Failed to toggle repost:', err);
      // Rollback
      setIsReposted(!nextReposted);
      setRepostCount((c) => Math.max(0, c + (!nextReposted ? 1 : -1)));
      updateViewerReposter(!nextReposted);
      onToggleRepost(reel.id, !nextReposted);
    } finally {
      repostInFlightRef.current = false;
    }
  }, [isReposted, reel.id, currentUserId, onToggleRepost, updateViewerReposter]);

  /* Tap handler: double tap likes & animates heart; single tap toggles pause */
  const handleDoubleTapZoneTap = useCallback(() => {
    if (showOptionsMenu) {
      setShowOptionsMenu(false);
      return;
    }
    const now = Date.now();
    if (lastTapRef.current !== null && now - lastTapRef.current < 320) {
      // Double tap detected
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = null;
      triggerLike();
    } else {
      lastTapRef.current = now;
      // Single tap after delay → toggle pause
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        lastTapRef.current = null;
        setPaused((p) => !p);
      }, 330);
    }
  }, [triggerLike, showOptionsMenu]);

  useEffect(() => {
    return () => {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    };
  }, [isActive, reel.media.typeUrl]);

  const shareUrl = deepLinkService.getLimeShareUrl(reel.id);
  const shareTitle = reel.caption || `Lime by @${reel.user.userName}`;
  const shareMessage = `${reel.caption ? `"${reel.caption}"\n\n` : ''}Watch @${reel.user.userName}'s Lime on Ourlime:\n${shareUrl}`;

  const handleShared = useCallback(() => {
    setShareCount((count) => count + 1);
    void limeService.incrementShareCount(reel.id);
  }, [reel.id]);

  const handleOpenShare = useCallback(async () => {
    if (!preparedThumbnailUrl && currentUserId === reel.userId) {
      try {
        const thumbnailUrl = await limeThumbnailService.ensureOwnedLimeThumbnail({
          reelId: reel.id,
          ownerUserId: reel.userId,
          viewerUserId: currentUserId,
          videoUri: reel.media.typeUrl,
          durationSeconds: reel.media.duration,
        });
        if (thumbnailUrl) setPreparedThumbnailUrl(thumbnailUrl);
      } catch (error: unknown) {
        console.warn(
          '[Limes.handleOpenShare] Thumbnail preparation failed:',
          error instanceof Error ? error.message : 'Unknown error'
        );
      }
    }
    setShareSheetVisible(true);
  }, [currentUserId, preparedThumbnailUrl, reel.id, reel.media.duration, reel.media.typeUrl, reel.userId]);

  const handleProfilePress = useCallback(() => {
    onProfilePress(reel.user.userName);
  }, [reel.user.userName, onProfilePress]);

  const handleEnterFullscreen = useCallback(() => {
    setIsFullscreen(true);
  }, []);

  const handleExitFullscreen = useCallback(() => {
    setIsFullscreen(false);
  }, []);

  return (
    <View style={[styles.reelContainer, { height, width: '100%' }]}>
      {/* 1. Video player & visual backdrop layer */}
      <View style={[styles.videoPlayer, { overflow: 'hidden' }]}>
        {/* Permanent branded base so Android surface gaps never expose a blank frame. */}
        <LimeVisualPlaceholder isLoading={false} />
        {videoFrame.fit === 'contain' ? <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000000' }]} /> : null}
        {/* Carries the picture's colours up behind the clock when a tall video leaves a little space there. */}
        {videoFrame.top > 0 && preparedThumbnailUrl && !posterFailed ? (
          <Image source={{ uri: preparedThumbnailUrl }} style={styles.blurredBackdrop} contentFit="cover" contentPosition="top" blurRadius={24} cachePolicy="memory-disk" />
        ) : null}

        <View style={[StyleSheet.absoluteFill, { top: videoFrame.top }]}>
        {shouldLoadVideo ? (
          <ReelVideoPlayer
            key={playUrl}
            ref={videoPlayerRef}
            url={playUrl}
            onPlaybackError={handlePlaybackError}
            onErrorVisibleChange={setHasPlaybackError}
            aspect={aspect}
            onPosterLoad={handlePosterLoad}
            isActive={isActive && !shareSheetVisible && !showReposters && !showOptionsMenu}
            paused={paused}
            speed={playbackSpeed ?? localSpeed}
            onSpeedChange={onPlaybackSpeedChange ?? setLocalSpeed}
            onSeekingChange={(seeking) => {
              if (seeking) {
                if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
                lastTapRef.current = null;
              }
              onSeekingChange?.(seeking);
            }}
            muted={muted}
            isFullscreen={isFullscreen}
            fullscreenButtonFrame={fullscreenButtonFrame}
            posterUrl={preparedThumbnailUrl && !posterFailed ? preparedThumbnailUrl : undefined}
            posterRevealHoldMs={reel.legacyLimeMigrationVersion
              ? LEGACY_POSTER_REVEAL_HOLD_MS
              : POSTER_REVEAL_HOLD_MS}
            onPosterError={() => setPosterFailed(true)}
            onExitFullscreen={handleExitFullscreen}
            onTogglePaused={() => setPaused((wasPaused) => !wasPaused)}
            onWatched={() => { if (currentUserId && !isOwnAuthor) viewTracker().track('lime', reel.id); }}
          />
        ) : (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {preparedThumbnailUrl && !posterFailed ? (
              <Image
                source={{ uri: preparedThumbnailUrl }}
                style={StyleSheet.absoluteFill}
                contentFit={videoFrame.fit}
                cachePolicy="memory-disk"
                onLoad={handlePosterLoad}
                onError={() => setPosterFailed(true)}
              />
            ) : (
              <LimeVisualPlaceholder isLoading={false} />
            )}
          </View>
        )}
        </View>
      </View>

      <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.5)']} style={styles.bottomShade} />

      {/* 2. Double-tap + single-tap zone: sits behind the controls, above the seek bar, and lets Retry through */}
      <Pressable
        style={styles.doubleTapZone}
        pointerEvents={hasPlaybackError ? 'none' : 'auto'}
        key={`tap-${reel.media.typeUrl}`}
        onPress={() => { if (!heldRef.current) handleDoubleTapZoneTap(); }}
        delayLongPress={300}
        onLongPress={() => { if (heldRef.current) return; heldRef.current = true; if (tapTimerRef.current) clearTimeout(tapTimerRef.current); videoPlayerRef.current?.beginHold(); }}
        onPressOut={() => videoPlayerRef.current?.endHold()}
        onTouchStart={(event) => {
          heldRef.current = false;
          touchOrigin.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        }}
        onTouchMove={(event) => {
          if (Math.hypot(event.nativeEvent.pageX - touchOrigin.current.x, event.nativeEvent.pageY - touchOrigin.current.y) > 10) {
            heldRef.current = true;
            videoPlayerRef.current?.endHold();
          }
        }}
      />

      {/* 3. Pause indicator — overlay */}
      {paused ? (
        <View style={styles.pauseOverlay} pointerEvents="none">
          <Play size={56} color="rgba(255,255,255,0.9)" />
        </View>
      ) : null}

      {/* 4. Animated Red Popped Heart on Double Tap */}
      <PlayfulFloatingHeart ref={heartRef} size={110} />

      {/* 5. Right Sidebar — highest z-index, fully interactive */}
      <View style={[styles.rightSidebar, railStyle]} pointerEvents="box-none">
        <TouchableOpacity onPress={onToggleMute} hitSlop={4} accessibilityRole="button" accessibilityLabel={muted ? 'Unmute Lime' : 'Mute Lime'} style={styles.plainBtn} activeOpacity={0.7}>
          {muted ? <VolumeX size={28} color="#ffffff" /> : <Volume2 size={28} color="#ffffff" />}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleEnterFullscreen}
          hitSlop={4}
          style={styles.plainBtn}
          accessibilityRole="button"
          accessibilityLabel="Watch Lime fullscreen"
          activeOpacity={0.7}
        >
          <Maximize2 size={26} color="#ffffff" />
        </TouchableOpacity>

        <AnimatedActionButton feedback="like" accessibilityLabel={isLiked ? 'Unlike Lime' : 'Like Lime'} onPress={toggleLikeButton} style={styles.actionBtn}>
          <Heart
            size={28}
            color={isLiked ? '#ef4444' : '#ffffff'}
            fill={isLiked ? '#ef4444' : 'none'}
          />
          <Text style={styles.actionCount}>{formatCompactCount(likeCount)}</Text>
        </AnimatedActionButton>

        <AnimatedActionButton feedback="comment" accessibilityLabel="Open Lime comments" onPress={onCommentPress} style={styles.actionBtn}>
          <MessageCircle size={28} color="#ffffff" />
          <Text style={styles.actionCount}>{formatCompactCount(reel.stats?.comments ?? 0)}</Text>
        </AnimatedActionButton>

        <AnimatedActionButton
          accessibilityLabel={isOwnReel ? 'You cannot repost your own Lime' : isReposted ? 'Remove Lime repost' : 'Repost Lime'}
          onPress={() => void toggleRepostButton()}
          disabled={isOwnReel}
          style={[styles.actionBtn, isOwnReel && { opacity: 0.45 }]}
        >
          <Repeat2
            size={28}
            color={isReposted ? '#10b981' : '#ffffff'}
          />
          <Text style={[styles.actionCount, isReposted && { color: '#10b981' }]}>{formatCompactCount(repostCount)}</Text>
        </AnimatedActionButton>

        <AnimatedActionButton feedback="share" accessibilityLabel="Share Lime" onPress={() => void handleOpenShare()} style={styles.actionBtn}>
          <Send size={28} color="#ffffff" />
          <Text style={styles.actionCount}>{formatCompactCount(shareCount)}</Text>
        </AnimatedActionButton>

        <View style={styles.plainBtn}>
          <SaveButton target={{ type: 'lime', itemId: reel.id, snapshot: { title: reel.caption || 'Lime', thumbnail: reel.thumbnailUrl || reel.media.thumbnailUrl || null, authorId: reel.userId || null } }} variant="video" iconSize={26} />
        </View>

        <TouchableOpacity
          onPress={() => setShowOptionsMenu((prev) => !prev)}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="More options"
          style={styles.plainBtn}
          activeOpacity={0.7}
        >
          <MoreVertical size={28} color="#ffffff" />
        </TouchableOpacity>
      </View>

      {/* Options Slide-Up Sheet */}
      <LimeOptionsSheet
        visible={showOptionsMenu}
        reel={reel}
        currentUserId={currentUserId}
        isFollowing={isFollowing}
        onClose={() => setShowOptionsMenu(false)}
        onEditRequest={() => {
          setShowOptionsMenu(false);
          onEditRequest?.(reel);
        }}
        onDeleteRequest={onDeleteRequest}
        onDeleted={(deletedReelId) => {
          setShowOptionsMenu(false);
          if (onDeleted) {
            onDeleted(deletedReelId);
          }
        }}
        onFollowToggle={onFollowToggle}
        onReport={onReport}
      />

      {/* 6. Bottom overlay (creator info + caption) */}
      <View style={[styles.bottomOverlay, { left: 16 + insets.left, right: (rail.width ?? 56) + 20 + insets.right }]} pointerEvents="box-none">
        {orderedReposters.length > 0 ? (
          <TouchableOpacity
            onPress={() => setShowReposters(true)}
            accessibilityRole="button"
            accessibilityLabel={reposterAccessibilityLabel}
            activeOpacity={0.82}
            style={styles.reposterBubbleAnchor}
          >
            {visibleReposters.map((reposter, reposterIndex) => (
              <ReposterAvatar
                key={reposter.userId}
                reposter={reposter}
                reposterIndex={reposterIndex}
                visibleReposterCount={visibleReposters.length}
              />
            ))}
            {hiddenReposterCount > 0 ? <ReposterOverflowBubble hiddenCount={hiddenReposterCount} /> : null}
          </TouchableOpacity>
        ) : null}

        <View style={styles.creatorRow} pointerEvents="box-none">
          <TouchableOpacity onPress={handleProfilePress} activeOpacity={0.8}>
            <Image
              source={{
                uri:
                  reel.user.profileImage ||
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(reel.user.firstName || 'L')}&background=10b981&color=fff`,
              }}
              style={styles.avatar}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
          </TouchableOpacity>
          <TouchableOpacity style={styles.creatorIdentity} onPress={handleProfilePress} activeOpacity={0.8}>
            <Text style={styles.creatorName} numberOfLines={1}>
              {reel.user.firstName} {reel.user.lastName}
            </Text>
            <Text style={styles.handle} numberOfLines={1}>@{reel.user.userName}</Text>
          </TouchableOpacity>
          {!isOwnAuthor ? (
            <TouchableOpacity
              onPress={() => onFollowToggle(reel.authorUserId, isFollowing)}
              style={[styles.followBtn, isFollowing && styles.followingBtn]}
              activeOpacity={0.8}
            >
              <Text style={[styles.followText, isFollowing && styles.followingText]}>
                {isFollowing ? 'Following' : 'Follow'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {reel.caption ? <LimeCaption caption={reel.caption} onProfilePress={onProfilePress} /> : null}

        <View style={styles.soundRow}>
          <Icon name="music" size={14} color="#10b981" />
          <Text style={[styles.soundText, { flexShrink: 1 }]} numberOfLines={1}>Original Sound – @{reel.user.userName}</Text>
          {/* Views (public on Limes, as on Instagram) */}
          <Text style={styles.soundText}>· {formatCompactCount(reel.views)} {reel.views === 1 ? 'view' : 'views'}</Text>
        </View>
      </View>

      <ShareContentSheet
        visible={shareSheetVisible}
        currentUserId={currentUserId}
        contentLabel="Lime"
        title={shareTitle}
        message={shareMessage}
        url={shareUrl}
        onClose={() => setShareSheetVisible(false)}
        onShared={handleShared}
      />

      <Modal
        visible={showReposters}
        transparent
        animationType="fade"
        presentationStyle="overFullScreen"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowReposters(false)}
      >
        <Pressable style={styles.reposterSheetBackdrop} onPress={() => setShowReposters(false)} />
        <SwipeDismissSurface
          visible={showReposters}
          onDismiss={() => setShowReposters(false)}
          handleColor="#64748b"
          accessibilityLabel="Swipe down to close Lime reposters"
          style={styles.reposterSheet}
        >
          <View style={styles.reposterSheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.reposterSheetTitle}>Reposted by</Text>
              <Text style={styles.reposterSheetSubtitle}>{repostCount} {repostCount === 1 ? 'person' : 'people'} shared this Lime with their audience.</Text>
            </View>
            <TouchableOpacity onPress={() => setShowReposters(false)} accessibilityLabel="Close Lime reposters" style={styles.reposterSheetClose}>
              <X size={20} color="#cbd5e1" />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.reposterSheetList} contentContainerStyle={{ paddingBottom: 24 }} nestedScrollEnabled>
            {orderedReposters.map((reposter) => (
              <TouchableOpacity
                key={reposter.userId}
                onPress={() => {
                  setShowReposters(false);
                  onProfilePress(reposter.userName);
                }}
                style={styles.reposterSheetRow}
              >
                <View style={styles.reposterSheetAvatar}>
                  <UserAvatar userId={reposter.userId} profileImage={reposter.profileImage} firstName={reposter.firstName || reposter.userName || 'L'} size={46} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.reposterSheetName} numberOfLines={1}>
                    {reposter.userId === currentUserId ? 'You' : `${reposter.firstName} ${reposter.lastName}`.trim()}
                  </Text>
                  <Text style={styles.reposterSheetHandle} numberOfLines={1}>@{reposter.userName}</Text>
                </View>
                <Text style={styles.reposterSheetProfileAction}>View profile</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </SwipeDismissSurface>
      </Modal>
    </View>
  );
}

export const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0,
  },
  emptyFeed: {
    // loadingScreen's flex: 1 collapses inside a list, so the message sat under the top bar.
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    paddingHorizontal: 24,
  },
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  topHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 100,
    elevation: 100,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 6,
  },
  topShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: -24,
  },
  viewerBackButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  viewerTitleContainer: {
    alignItems: 'center',
  },
  viewerTitle: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '900',
  },
  viewerSubtitle: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  viewerHeaderSpacer: {
    width: 42,
    height: 42,
  },
  tabToggleRow: {
    flexDirection: 'row',
    flexShrink: 1,
    alignItems: 'center',
    gap: 12,
  },
  tabBtn: {
    paddingVertical: 4,
  },
  tabText: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 16,
    fontWeight: '700',
    textShadowColor: 'rgba(0, 0, 0, 0.4)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  activeTabText: {
    color: '#ffffff',
    fontWeight: '800',
  },
  // Out of the row's flow, so the selected tab's label stays level with the other one.
  activeTabIndicator: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 3,
    backgroundColor: '#10b981',
    borderRadius: 2,
  },
  tabDivider: {
    width: 1,
    height: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  iconHeaderBtn: {
    padding: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#10b981',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: '#10b981',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  createButtonText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  loadMoreFooter: {
    width: '100%',
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reelContainer: {
    width: '100%',
    flex: 1,
    backgroundColor: '#000000',
  },
  videoPlayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  videoBufferingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  // Wider than the screen, so the soft edges of the blur stay out of sight.
  blurredBackdrop: {
    position: 'absolute',
    top: -60,
    left: -60,
    right: -60,
    bottom: 0,
  },
  bottomShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 220,
  },
  /* Transparent double-tap zone behind the sidebar controls; stops above the seek bar, which it used to cover */
  doubleTapZone: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: LIME_SEEK_STRIP,
    zIndex: 10,
    backgroundColor: 'transparent',
  },
  pauseOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    zIndex: 11,
  },
  heartPop: {
    position: 'absolute',
    alignSelf: 'center',
    top: '40%',
    zIndex: 99,
  },
  rightSidebar: {
    position: 'absolute',
    right: 8,
    bottom: LIME_SEEK_STRIP,
    alignItems: 'center',
    gap: 12,
    zIndex: 99,
  },
  // Only as tall as the icon and count, so the space between every pair of buttons looks the same.
  actionBtn: {
    minWidth: 52,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.95,
    shadowRadius: 6,
  },
  plainBtn: {
    minWidth: 52,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.95,
    shadowRadius: 6,
  },
  actionCount: {
    color: '#ffffff',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    marginTop: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.95)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  bottomOverlay: {
    position: 'absolute',
    left: 16,
    bottom: LIME_SEEK_STRIP,
    right: 80,
    zIndex: 20,
  },
  creatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  creatorIdentity: {
    flexShrink: 1,
    maxWidth: '55%',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  creatorName: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  handle: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 12,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  followBtn: {
    minHeight: 36,
    justifyContent: 'center',
    marginLeft: 2,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#10b981',
  },
  followingBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.5)',
  },
  followText: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  followingText: {
    color: '#ffffff',
  },
  caption: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 19,
    marginBottom: 6,
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  captionLink: { color: '#6ee7b7', fontWeight: '800' },
  videoProgressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 3, backgroundColor: 'rgba(255,255,255,0.24)', zIndex: 110 },
  videoProgressFill: { height: '100%', backgroundColor: '#10b981' },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  soundText: {
    color: '#e2e8f0',
    fontSize: 12,
    fontWeight: '600',
    textShadowColor: 'rgba(0, 0, 0, 0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  fullscreenContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  fullscreenExitButton: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.36)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
    zIndex: 120,
    elevation: 20,
  },
  playbackErrorOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 42,
    backgroundColor: 'rgba(2,6,23,0.78)',
    zIndex: 115,
  },
  playbackErrorTitle: { color: '#ffffff', fontSize: 17, fontWeight: '900', textAlign: 'center' },
  playbackErrorMessage: { color: '#cbd5e1', fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 5 },
  playbackRetryButton: {
    minWidth: 92,
    minHeight: 44,
    marginTop: 14,
    paddingHorizontal: 18,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10b981',
  },
  playbackRetryText: { color: '#ffffff', fontSize: 14, fontWeight: '900' },
  reposterBubbleAnchor: {
    position: 'absolute',
    left: 0,
    bottom: '100%',
    marginBottom: 12,
    zIndex: 40,
    minHeight: 48,
    paddingRight: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  reposterBubbleShell: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#020617',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 10,
  },
  reposterBubbleAvatar: { width: '100%', height: '100%', borderRadius: 22 },
  reposterBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#020617',
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reposterOverflowBubble: {
    width: 40,
    height: 40,
    marginLeft: -10,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.8)',
    backgroundColor: '#020617',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 10,
  },
  reposterCountText: { color: '#ffffff', fontSize: 11, fontWeight: '900' },
  reposterSheetBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.58)' },
  reposterSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '72%',
    backgroundColor: '#0f172a',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  reposterSheetHeader: { flexDirection: 'row', alignItems: 'center', paddingTop: 8, paddingBottom: 14 },
  reposterSheetTitle: { color: '#ffffff', fontSize: 21, fontWeight: '900' },
  reposterSheetSubtitle: { color: '#94a3b8', fontSize: 12, lineHeight: 17, marginTop: 3 },
  reposterSheetClose: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#1e293b', alignItems: 'center', justifyContent: 'center', marginLeft: 12 },
  reposterSheetList: { flexGrow: 0 },
  reposterSheetRow: { minHeight: 68, flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.1)' },
  reposterSheetAvatar: { width: 46, height: 46, borderRadius: 23, marginRight: 12 },
  reposterSheetName: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  reposterSheetHandle: { color: '#94a3b8', fontSize: 12, marginTop: 2 },
  reposterSheetProfileAction: { color: '#34d399', fontSize: 12, fontWeight: '800', marginLeft: 10 },
});
