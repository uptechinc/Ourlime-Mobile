import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import Icon from 'react-native-vector-icons/Feather';
import { postAuthorizationService } from '@/lib/services/PostAuthorizationService';
import UserAvatar from '@/components/ui/UserAvatar';
import { PostService, type PostOrigin, type PostUser } from '@/lib/services/PostService';
import { RelationshipService } from '@/lib/services/RelationshipService';
import { AuthService } from '@/lib/services/AuthService';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import SwipeDismissHandle from '@/components/ui/SwipeDismissHandle';
import { SkeletonLikeUserRow } from '@/components/home/SkeletonLoaders';
import { useSwipeDismiss } from '@/lib/hooks/useSwipeDismiss';
import ReadableColumn from '@/components/ui/ReadableColumn';

type LikesModalProps = { visible: boolean; postId: string; origin: PostOrigin; onClose: () => void };

const postService = PostService.getInstance();
const relationshipService = RelationshipService.getInstance();
const authService = AuthService.getInstance();
const LIKE_SKELETON_ROWS = ['like-skeleton-1', 'like-skeleton-2', 'like-skeleton-3', 'like-skeleton-4', 'like-skeleton-5'] as const;

export default function LikesModal({ visible, postId, origin, onClose }: LikesModalProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [users, setUsers] = useState<PostUser[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [actingUserId, setActingUserId] = useState<string>();
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [friendRequestedIds, setFriendRequestedIds] = useState<Set<string>>(new Set());
  const [feedback, setFeedback] = useState<{ title: string; message: string } | null>(null);
  const swipeDismiss = useSwipeDismiss({ visible, onDismiss: onClose, disabled: loading || Boolean(actingUserId) });

  const handleNavigateProfile = (user: PostUser) => {
    onClose();
    const currentUserId = authService.getCurrentUser()?.uid;
    if (currentUserId && user.id === currentUserId) {
      router.push('/(tabs)/Profile');
      return;
    }
    if (user.userName) {
      router.push({ pathname: '/profile/[username]', params: { username: user.userName } });
    }
  };

  // Show each person's real state (already following, already friends or requested) instead of a Follow button that does nothing.
  const loadRelationships = useCallback(async (pageUsers: PostUser[]) => {
    const currentUserId = authService.getCurrentUser()?.uid;
    if (!currentUserId) return;
    const others = pageUsers.filter((user) => user.id !== currentUserId);
    const states = await Promise.all(others.map(async (user) => ({
      id: user.id,
      following: await relationshipService.checkFollowStatus(currentUserId, user.id).catch(() => false),
      friendship: await relationshipService.checkFriendshipDirection(currentUserId, user.id),
    })));
    setFollowedIds((current) => {
      const next = new Set(current);
      states.forEach((state) => { if (state.following) next.add(state.id); });
      return next;
    });
    setFriendRequestedIds((current) => {
      const next = new Set(current);
      states.forEach((state) => { if (state.friendship === 'outgoing' || state.friendship === 'accepted') next.add(state.id); });
      return next;
    });
  }, []);

  const load = useCallback(async (nextCursor?: string | null) => {
    setLoading(true);
    try {
      const page = await postService.fetchPostLikes(postId, origin, nextCursor);
      void loadRelationships(page.users);
      setUsers((current) => nextCursor ? [...current, ...page.users.filter((user) => !current.some((item) => item.id === user.id))] : page.users);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (error: unknown) {
      setFeedback({ title: 'Likes unavailable', message: error instanceof Error ? error.message : 'Please try again' });
    } finally {
      setLoading(false);
    }
  }, [loadRelationships, origin, postId]);

  const handleFriendRequest = async (userId: string) => {
    const currentUserId = authService.getCurrentUser()?.uid;
    if (!currentUserId) return setFeedback({ title: 'Sign in required', message: 'Sign in to add friends.' });
    setActingUserId(userId);
    try {
      await relationshipService.sendFriendRequest(currentUserId, userId);
      setFriendRequestedIds((current) => new Set(current).add(userId));
    } catch (error: unknown) {
      setFeedback({ title: 'Request not sent', message: error instanceof Error ? error.message : 'Please try again' });
    } finally {
      setActingUserId(undefined);
    }
  };

  useEffect(() => {
    if (!visible) return;
    setUsers([]);
    setCursor(null);
    setHasMore(false);
    void load();
  }, [visible, postId, load]);

  const handleFollow = async (userId: string) => {
    const currentUserId = authService.getCurrentUser()?.uid;
    if (!currentUserId) return setFeedback({ title: 'Sign in required', message: 'Sign in to follow people.' });
    setActingUserId(userId);
    try {
      await relationshipService.setFollowing(currentUserId, userId, true);
      setFollowedIds((current) => new Set(current).add(userId));
    } catch (error: unknown) {
      setFeedback({ title: 'Could not follow', message: error instanceof Error ? error.message : 'Please try again' });
    } finally {
      setActingUserId(undefined);
    }
  };

  return (
    <>
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent presentationStyle="overFullScreen" animationType="none" onRequestClose={swipeDismiss.dismissWithAnimation}>
      <Animated.View style={[styles.safeArea, swipeDismiss.animatedStyle]}><ReadableColumn>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <SwipeDismissHandle gesture={swipeDismiss.gesture} color={colors.border} animatedStyle={swipeDismiss.handleAnimatedStyle} accessibilityLabel="Swipe down to close likes" />
        <View style={styles.header}>
          <Text style={styles.title}>Likes</Text>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}><Icon name="x" size={23} color={colors.icon} /></TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.content}>
          {users.map((user) => {
            const isSelf = user.id === authService.getCurrentUser()?.uid;
            return (
            <View key={user.id} style={styles.userRow}>
              <TouchableOpacity onPress={() => handleNavigateProfile(user)} style={styles.userTouchable}>
                <UserAvatar userId={user.id} profileImage={user.profileImage} firstName={user.firstName || user.userName} size={46} />
                <View style={styles.userCopy}>
                  <View style={styles.nameRow}><Text style={styles.name}>{user.firstName} {user.lastName}</Text>{postAuthorizationService.isIdentityVerified(user) ? <Icon name="check-circle" size={14} color={colors.accent} style={styles.verifiedIcon} /> : null}</View>
                  <Text style={styles.username}>@{user.userName}</Text>
                </View>
              </TouchableOpacity>
              {isSelf ? <Text style={styles.youLabel}>You</Text> : <>
              <TouchableOpacity onPress={() => void handleFollow(user.id)} disabled={followedIds.has(user.id) || actingUserId === user.id} style={[styles.followButton, followedIds.has(user.id) && styles.followingButton]}>
                {actingUserId === user.id ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Text style={[styles.followText, followedIds.has(user.id) && styles.followingText]}>{followedIds.has(user.id) ? 'Following' : 'Follow'}</Text>}
              </TouchableOpacity>
              <TouchableOpacity onPress={() => void handleFriendRequest(user.id)} disabled={friendRequestedIds.has(user.id) || actingUserId === user.id} style={[styles.friendButton, friendRequestedIds.has(user.id) && styles.friendRequestedButton]}><Icon name={friendRequestedIds.has(user.id) ? 'check' : 'user-plus'} size={17} color={friendRequestedIds.has(user.id) ? colors.successText : colors.icon} /></TouchableOpacity>
              </>}
            </View>
            );
          })}
          {!loading && users.length === 0 ? <View style={styles.empty}><Icon name="heart" size={38} color={colors.disabledText} /><Text style={styles.emptyText}>No likes yet</Text></View> : null}
          {loading && users.length === 0 ? (
            <View accessibilityLabel="Loading likes">
              {LIKE_SKELETON_ROWS.map((rowId) => <SkeletonLikeUserRow key={rowId} />)}
            </View>
          ) : null}
          {loading && users.length > 0 ? <ActivityIndicator style={styles.loader} color={colors.accent} /> : null}
          {hasMore && !loading ? <TouchableOpacity onPress={() => void load(cursor)} style={styles.loadMore}><Text style={styles.loadMoreText}>Load more</Text></TouchableOpacity> : null}
        </ScrollView>
      </SafeAreaView>
      </ReadableColumn></Animated.View>
      <CustomModal visible={feedback !== null} type="danger" title={feedback?.title ?? ''} message={feedback?.message ?? ''} onClose={() => setFeedback(null)} />
    </Modal>
    </>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  header: { flexDirection: 'row', alignItems: 'center', padding: 15, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  title: { flex: 1, fontSize: 18, fontWeight: '800', color: colors.text },
  closeButton: { padding: 7 },
  content: { padding: 16, flexGrow: 1 },
  userRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  userTouchable: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  userCopy: { flex: 1, marginLeft: 11 },
  nameRow: { flexDirection: 'row', alignItems: 'center' },
  name: { color: colors.text, fontWeight: '800' },
  verifiedIcon: { marginLeft: 4 },
  username: { color: colors.mutedText, fontSize: 13 },
  followButton: { minWidth: 82, paddingHorizontal: 13, paddingVertical: 8, alignItems: 'center', borderRadius: 16, backgroundColor: colors.accent },
  followingButton: { backgroundColor: colors.control },
  followText: { color: colors.onAccent, fontWeight: '700' },
  followingText: { color: colors.mutedText },
  youLabel: { color: colors.mutedText, fontWeight: '700', fontSize: 13, paddingHorizontal: 8 },
  friendButton: { marginLeft: 7, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.control },
  friendRequestedButton: { backgroundColor: colors.successSurface },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { marginTop: 10, color: colors.mutedText },
  loader: { margin: 20 },
  loadMore: { alignItems: 'center', padding: 14 },
  loadMoreText: { color: colors.accentText, fontWeight: '800' },
});
