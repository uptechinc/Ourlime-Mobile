import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Platform,
  RefreshControl,
  Text,
  TouchableOpacity,
  View,
  type ListRenderItemInfo,
  type ViewToken,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useNavigation } from 'expo-router';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { ParamListBase } from '@react-navigation/native';
import type { UserProfile } from '@/lib/services/AuthService';
import type { FeedFilter as ApiFeedFilter, FeedScope, PostItem } from '@/lib/services/PostService';
import { FeedResourceService } from '@/lib/services/FeedResourceService';
import { useFeedQuery } from '@/lib/hooks/useFeedQuery';
import { viewTracker } from '@/lib/services/ViewTracker';
import { CreatePostSection } from './MiddleSectionComponent/CreatePostSection/CreatePostSection';
import { FeedsFilterSection, type FeedFilter, type FeedSource } from './MiddleSectionComponent/FeedsFilterSection/FeedsFilterSection';
import CommentsModal from './MiddleSectionComponent/CommentsModal/CommentsModal';
import PollCardSection from './MiddleSectionComponent/PostCardSection/PollCardSection';
import PostCardSection from './MiddleSectionComponent/PostCardSection/PostCardSection';
import SuggestedUsersSection from '@/components/home/SuggestedUsersSection';
import ActivityCard from '@/components/home/ActivityCard';
import GamesFeedCard from '@/components/home/GamesFeedCard';
import PromotedContentCard from '@/components/home/PromotedContentCard';
import SponsoredPostCard from '@/components/ads/pilot/SponsoredPostCard';
import { adPilotService, SPONSORED_MAX_SLOTS, sponsoredSlotAfter, type SponsoredPost } from '@/lib/services/AdPilotService';
import FriendSearchPanel from '@/components/home/FriendSearchPanel';
import { SkeletonPostCard } from '@/components/home/SkeletonLoaders';
import HomeNeedsAttention from '@/components/home/HomeNeedsAttention';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { pickActivePostId, resolveActivePostId } from '@/lib/posts/activeFeedPost';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useAppDrawer } from '@/lib/contexts/AppDrawerContext';

type MiddleSectionProps = {
  userProfile: UserProfile;
  onCreatePost: () => void;
};

const feedResourceService = FeedResourceService.getInstance();
const apiFilterByUiFilter: Record<FeedFilter, ApiFeedFilter> = {
  All: 'all',
  Photos: 'photo',
  Videos: 'video',
  Sound: 'audio',
  Documents: 'document',
  Links: 'link',
  Events: 'event',
  Polls: 'poll',
  Trending: 'trending',
  Saved: 'saved',
};
const emptyPostsLabelByFilter: Record<FeedFilter, string> = {
  All: 'posts',
  Photos: 'photo posts',
  Videos: 'video posts',
  Sound: 'audio posts',
  Documents: 'document posts',
  Links: 'link posts',
  Events: 'event posts',
  Polls: 'polls',
  Trending: 'trending posts',
  Saved: 'saved posts',
};

// Viewability config: a post is "visible" when at least 40% of it is in the viewport
const VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 40,
  minimumViewTime: 150,
} as const;

// A post counts as viewed (Instagram-style) once at least half of it has been on screen for a second.
const VIEW_IMPRESSION_CONFIG = {
  itemVisiblePercentThreshold: 50,
  minimumViewTime: 1000,
} as const;

// Sentinel IDs for the injected non-post rows
const HEADER_ID = '__header__';
const FILTERS_ID = '__filters__';
const LOADING_ID = '__loading__';
const EMPTY_ID = '__empty__';
const ERROR_ID = '__error__';
const FOOTER_ID = '__footer__';

type FeedRow =
  | { kind: 'header' }
  | { kind: 'attention' }
  | { kind: 'filters' }
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'error'; message: string }
  | { kind: 'post'; post: PostItem; index: number }
  | { kind: 'promoted' }
  | { kind: 'sponsored'; post: SponsoredPost }
  | { kind: 'activity' }
  | { kind: 'suggested' }
  | { kind: 'games' }
  | { kind: 'footer' };

function rowKey(row: FeedRow): string {
  if (row.kind === 'post') return `post-${row.post.id}`;
  if (row.kind === 'sponsored') return `sponsored-${row.post.serveId}`;
  if (row.kind === 'error') return ERROR_ID;
  if (row.kind === 'loading') return LOADING_ID;
  if (row.kind === 'empty') return EMPTY_ID;
  if (row.kind === 'header') return HEADER_ID;
  if (row.kind === 'filters') return FILTERS_ID;
  if (row.kind === 'footer') return FOOTER_ID;
  return row.kind;
}

export default function MiddleSection({ userProfile, onCreatePost }: MiddleSectionProps) {
  const { colors, isDark } = useAppTheme();
  const { state: drawerState } = useAppDrawer();
  const [loadingMore, setLoadingMore] = useState(false);
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FeedFilter>('All');
  const [activeFeedSource, setActiveFeedSource] = useState<FeedSource>('home');
  const [activePostId, setActivePostId] = useState<string | null>(null);

  const feedQuery = useMemo(() => ({
    userId: userProfile.uid,
    scope: activeFeedSource as FeedScope,
    filter: apiFilterByUiFilter[activeFilter],
  }), [activeFeedSource, activeFilter, userProfile.uid]);
  const { resource, refresh: refreshFeed, loadMore: loadMoreFeed, setScrollOffset } = useFeedQuery(feedQuery);
  const posts = resource.data?.posts ?? [];
  const displayedPosts = posts;
  const isLoading = !resource.data && (resource.status === 'idle' || resource.status === 'hydrating');
  const refreshing = resource.status === 'refreshing';
  const feedError = resource.error?.message ?? null;
  const nextCursor = resource.data?.nextCursor ?? null;
  const hasMore = resource.data?.hasMore === true;

  const [activeMediaPostId, setActiveMediaPostId] = useState<string | null>(null);


  const activePost = activePostId ? posts.find((post) => post.id === activePostId) ?? null : null;

  const flatListRef = useRef<FlatList<FeedRow>>(null);

  const handleRefresh = useCallback(async () => {
    if (isPullRefreshing) return;
    setIsPullRefreshing(true);
    try {
      await refreshFeed();
    } finally {
      setIsPullRefreshing(false);
    }
  }, [isPullRefreshing, refreshFeed]);

  // Tapping Feeds while already on Feeds jumps to the top and refreshes.
  const navigation = useNavigation<BottomTabNavigationProp<ParamListBase>>();
  useEffect(() => navigation.addListener('tabPress', () => {
    if (!navigation.isFocused()) return;
    flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
    void handleRefresh();
  }), [navigation, handleRefresh]);

  const handleFilterChange = useCallback((filter: FeedFilter) => {
    if (filter === activeFilter) return;
    setActiveFilter(filter);
    setActiveMediaPostId(null);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeFilter]);

  const handleFeedSourceChange = useCallback((source: FeedSource) => {
    if (source === activeFeedSource) return;
    setActiveMediaPostId(null);
    setActiveFeedSource(source);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [activeFeedSource]);

  const handleLoadMore = useCallback(async () => {
    if (!hasMore || !nextCursor || loadingMore || refreshing || isLoading) return;
    setLoadingMore(true);
    try {
      await loadMoreFeed();
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, isLoading, loadMoreFeed, loadingMore, nextCursor, refreshing]);

  // Stable handlers so memoised post cards only re-render when their own post changes.
  const handleCommentClick = useCallback((postId: string) => setActivePostId(postId), []);
  const handlePostDelete = useCallback((postId: string) => {
    void feedResourceService.removePosts((post) => post.id === postId);
  }, []);
  const handleAuthorBlocked = useCallback((userId: string) => {
    void feedResourceService.removePosts((post) => post.userId === userId);
  }, []);
  const handlePostUpdate = useCallback((updatedPost: PostItem) => {
    void feedResourceService.patchPost(updatedPost);
  }, []);

  const lastVisiblePostIdsRef = useRef<string[]>([]);
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const visiblePostRows = viewableItems
        .map((token) => token.item as FeedRow)
        .filter((row): row is Extract<FeedRow, { kind: 'post' }> => row.kind === 'post');
      lastVisiblePostIdsRef.current = visiblePostRows.map((row) => row.post.id);
      // Prefers a visible post with a video, so scrolling a little past it (or back up to the post above) keeps it playing.
      setActiveMediaPostId(pickActivePostId(visiblePostRows.map((row) => row.post)));
    },
  ).current;

  // A filter, feed or refresh change can drop the active post without the visible rows changing, so no event follows.
  const loadedPosts = resource.data?.posts;
  useEffect(() => {
    setActiveMediaPostId((currentPostId) => resolveActivePostId(currentPostId, lastVisiblePostIdsRef.current, loadedPosts ?? []));
  }, [activeMediaPostId, loadedPosts]);

  // The author's own views never count; the tracker and the recordViews function handle repeats.
  const viewerIdRef = useRef(userProfile.uid);
  viewerIdRef.current = userProfile.uid;
  const impressedServesRef = useRef(new Set<string>());
  const onImpressionItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      for (const token of viewableItems) {
        const row = token.item as FeedRow;
        if (row.kind === 'post' && row.post.id && row.post.userId !== viewerIdRef.current) viewTracker().track('post', row.post.id);
        // Sponsored posts count the same way; the server ignores repeats of one serve.
        if (row.kind === 'sponsored' && !impressedServesRef.current.has(row.post.serveId)) {
          impressedServesRef.current.add(row.post.serveId);
          void adPilotService.recordEvent('impression', row.post);
        }
      }
    },
  ).current;
  const viewabilityPairs = useRef([
    { viewabilityConfig: VIEWABILITY_CONFIG, onViewableItemsChanged },
    { viewabilityConfig: VIEW_IMPRESSION_CONFIG, onViewableItemsChanged: onImpressionItemsChanged },
  ]).current;

  // Advertising pilot: at most one Sponsored post after every 8th post, on the Home feed with no filter. Loaded once
  // per screen when the feed is long enough; the server decides whether this member sees ads at all.
  const showsSponsored = activeFeedSource === 'home' && activeFilter === 'All';
  const [sponsoredPosts, setSponsoredPosts] = useState<SponsoredPost[]>([]);
  const sponsoredRequestedRef = useRef(false);
  useEffect(() => {
    if (!showsSponsored || sponsoredRequestedRef.current || posts.length < 8) return;
    sponsoredRequestedRef.current = true;
    void adPilotService.sponsored(SPONSORED_MAX_SLOTS).then(setSponsoredPosts);
  }, [showsSponsored, posts.length]);

  const activeMediaIndex = activeMediaPostId
    ? posts.findIndex((post) => post.id === activeMediaPostId)
    : -1;

  const suggestedIndexRef = useRef<number>(5);
  useEffect(() => {
    if (posts.length >= 5) {
      const maxIdx = Math.max(5, Math.min(12, posts.length - 1));
      suggestedIndexRef.current = Math.floor(Math.random() * (maxIdx - 5 + 1)) + 5;
    }
  }, [posts.length]);

  const rows: FeedRow[] = [
    { kind: 'header' },
    { kind: 'attention' },
    { kind: 'filters' },
    ...(isLoading
      ? [{ kind: 'loading' as const }]
      : feedError
      ? [{ kind: 'error' as const, message: feedError }]
      : displayedPosts.length === 0
      ? [{ kind: 'empty' as const }]
      : displayedPosts.flatMap<FeedRow>((post, index) => {
          const rows: FeedRow[] = [{ kind: 'post', post, index }];
          if (index === 1) rows.push({ kind: 'promoted' });
          if (index === 2) rows.push({ kind: 'activity' });
          // Website left-column Games card, shown in the feed on mobile.
          if (index === 5) rows.push({ kind: 'games' });
          if (index === suggestedIndexRef.current) rows.push({ kind: 'suggested' });
          const sponsored = showsSponsored ? sponsoredSlotAfter(index, sponsoredPosts) : null;
          if (sponsored) rows.push({ kind: 'sponsored', post: sponsored });
          return rows;
        })),
    { kind: 'footer' },
  ];

  const renderRow = useCallback(
    ({ item: row }: ListRenderItemInfo<FeedRow>) => {
      switch (row.kind) {
        case 'header':
          return (
            <View style={{
              marginHorizontal: 16,
              marginBottom: 16,
              padding: 18,
              borderRadius: 20,
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              shadowColor: '#000000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.05,
              shadowRadius: 8,
              elevation: 3,
            }}>
              <CreatePostSection
                onCreatePost={onCreatePost}
                profileImageUrl={userProfile.profilePicture}
                userInitial={userProfile.firstName}
              />
            </View>
          );

        case 'attention':
          return <HomeNeedsAttention userId={userProfile.uid} />;

        case 'filters':
          return (
            <View style={{ marginHorizontal: 16, marginBottom: 10 }}>
              <FeedsFilterSection
                activeFilter={activeFilter}
                onFilterChange={handleFilterChange}
                activeFeedSource={activeFeedSource}
                onFeedSourceChange={handleFeedSourceChange}
              />
              {activeFeedSource === 'friends' ? <View style={{ marginTop: 10 }}><FriendSearchPanel /></View> : null}
            </View>
          );

        case 'loading':
          return (
            <View style={{ paddingHorizontal: 12 }}>
              <SkeletonPostCard />
              <SkeletonPostCard />
            </View>
          );

        case 'error':
          return (
            <View style={{
              minHeight: 340,
              marginHorizontal: 16,
              paddingHorizontal: 26,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 20,
              borderWidth: 1,
              borderColor: isDark ? '#7f1d1d' : '#fecaca',
              backgroundColor: isDark ? '#450a0a' : '#fff7f7',
            }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: isDark ? '#7f1d1d' : '#fee2e2', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <Icon name="alert-triangle" size={30} color="#c64d53" />
              </View>
              <Text style={{ color: isDark ? '#fca5a5' : '#991b1b', fontSize: 20, fontWeight: '700', textAlign: 'center' }}>Could not load your feed</Text>
              <Text style={{ marginTop: 9, color: isDark ? '#fecaca' : '#7f1d1d', fontSize: 13, textAlign: 'center' }}>{row.message}</Text>
              <TouchableOpacity
                onPress={() => { void refreshFeed(); }}
                style={{ marginTop: 18, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 18, backgroundColor: '#10b981' }}
              >
                <Text style={{ color: '#ffffff', fontWeight: '700' }}>Retry</Text>
              </TouchableOpacity>
            </View>
          );

        case 'empty': {
          const isCommunities = activeFeedSource === 'communities';
          const isFriends = activeFeedSource === 'friends';
          const emptyTitle = isCommunities
            ? (activeFilter === 'All' ? 'No community posts yet' : `No ${emptyPostsLabelByFilter[activeFilter]} in your communities`)
            : isFriends
            ? (activeFilter === 'All' ? 'No posts from friends yet' : `No ${emptyPostsLabelByFilter[activeFilter]} from friends`)
            : (activeFilter === 'All' ? 'Your feed is quiet!' : `No ${emptyPostsLabelByFilter[activeFilter]} yet`);
          const emptySubtitle = isCommunities
            ? 'Join communities or share the first post to get discussions started.'
            : isFriends
            ? 'Connect with friends or pull down to check for updates.'
            : (activeFilter === 'All'
              ? 'Say hello or share what is on your mind to get the lime started.'
              : 'Try selecting another filter or pulling down to refresh.');
          return (
            <View style={{ minHeight: 360, paddingHorizontal: 32, alignItems: 'center', justifyContent: 'center' }}>
              <Image
                source={require('@/assets/images/stickers/greetings/Hello.png')}
                style={{ width: 140, height: 140, marginBottom: 14 }}
                resizeMode="contain"
                accessibilityLabel="Friendly Welcome"
              />
              <Text style={{ color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>
                {emptyTitle}
              </Text>
              <Text style={{ marginTop: 8, color: colors.mutedText, fontSize: 15, textAlign: 'center', maxWidth: 280, lineHeight: 22 }}>
                {emptySubtitle}
              </Text>
              {activeFilter === 'All' ? (
                <TouchableOpacity
                  onPress={onCreatePost}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Create a Post"
                  style={{
                    marginTop: 18,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingHorizontal: 22,
                    paddingVertical: 12,
                    borderRadius: 999,
                    backgroundColor: '#10b981',
                    shadowColor: '#10b981',
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.3,
                    shadowRadius: 8,
                    elevation: 4,
                  }}
                >
                  <Icon name="edit-3" size={16} color="#ffffff" />
                  <Text style={{ color: '#ffffff', fontWeight: '800', fontSize: 14 }}>Create a Post</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          );
        }

        case 'post': {
          const shouldLoadVideo = activeMediaIndex < 0 ? row.index < 2 : Math.abs(row.index - activeMediaIndex) <= 1;
          return (
            <View style={{ width: '100%', paddingHorizontal: 12, marginBottom: 14 }}>
              {row.post.type === 'poll' ? (
                <PollCardSection
                  post={row.post}
                  isVisible={activeMediaPostId === row.post.id}
                  shouldLoadVideo={shouldLoadVideo}
                  onCommentClick={handleCommentClick}
                  onPostDelete={handlePostDelete}
                  onAuthorBlocked={handleAuthorBlocked}
                  onPostUpdate={handlePostUpdate}
                />
              ) : (
                <PostCardSection
                  post={row.post}
                  isVisible={activeMediaPostId === row.post.id}
                  shouldLoadVideo={shouldLoadVideo}
                  onCommentClick={handleCommentClick}
                  onPostDelete={handlePostDelete}
                  onAuthorBlocked={handleAuthorBlocked}
                  onPostUpdate={handlePostUpdate}
                />
              )}
            </View>
          );
        }

        case 'sponsored':
          return <SponsoredPostCard post={row.post} />;

        case 'promoted':
          return <View style={{ marginHorizontal: 16 }}><PromotedContentCard /></View>;

        case 'activity':
          return <View style={{ marginHorizontal: 16 }}><ActivityCard userId={userProfile.uid} /></View>;

        case 'suggested':
          return <View style={{ marginHorizontal: 16 }}><SuggestedUsersSection /></View>;

        case 'games':
          return <View style={{ marginHorizontal: 16, marginBottom: 14 }}><GamesFeedCard /></View>;

        case 'footer':
          return (
            <View>
              {loadingMore ? (
                <ActivityIndicator color="#10b981" style={{ marginVertical: 18 }} />
              ) : !hasMore && posts.length > 0 ? (
                <Text style={{ marginVertical: 22, color: '#9ca3af', textAlign: 'center', fontSize: 13 }}>
                  That&apos;s a wrap. No more posts.
                </Text>
              ) : null}
              <CopyrightFooter />
            </View>
          );

        default:
          return null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      activeFilter,
      activeFeedSource,
      activeMediaIndex,
      activeMediaPostId,
      isLoading,
      feedError,
      loadingMore,
      hasMore,
      posts.length,
      userProfile,
      onCreatePost,
    ],
  );

  return (
    <>
      <FlatList
        ref={flatListRef}
        data={rows}
        keyExtractor={rowKey}
        renderItem={renderRow}
        scrollEnabled={drawerState === 'closed'}
        style={{ flex: 1, backgroundColor: colors.canvas }}
        contentContainerStyle={{ paddingTop: 16, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
        viewabilityConfigCallbackPairs={viewabilityPairs}
        onEndReached={() => void handleLoadMore()}
        onEndReachedThreshold={0.4}
        onScroll={(event) => setScrollOffset(event.nativeEvent.contentOffset.y)}
        scrollEventThrottle={250}
        refreshControl={
          <RefreshControl
            refreshing={isPullRefreshing}
            onRefresh={() => { void handleRefresh(); }}
            tintColor="#10b981"
            colors={['#10b981']}
          />
        }
        removeClippedSubviews={Platform.OS === 'android'}
        maxToRenderPerBatch={4}
        windowSize={7}
        initialNumToRender={5}
      />

      {activePost ? (
        <CommentsModal
          post={activePost}
          userId={userProfile.uid}
          onClose={() => setActivePostId(null)}
          onPostUpdate={handlePostUpdate}
        />
      ) : null}
    </>
  );
}
