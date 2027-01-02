import { useMemo, useState, useEffect, memo } from 'react';
import FeedPollBody from '@/components/polls/FeedPollBody';
import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { PostService, type PostItem } from '@/lib/services/PostService';
import ImageAndVideoPostSection from './ImageAndVideoPostSection/ImageAndVideoPostSection';
import UserAvatar from '@/components/ui/UserAvatar';
import PostOptionsSheet from './PostOptionsSheet';
import EditPostModal from './EditPostModal';
import { feedCardContainerStyle } from './feedCardStyles';
import PostLinkPreview from './PostLinkPreview';
import { findFirstUrl } from '@/lib/services/OpenGraphService';
import CustomModal from '@/components/ui/CustomModal';
import LikesModal from './LikesModal';
import IdentityBadges from './IdentityBadges';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { useCountdownTicker } from '@/lib/hooks/useCountdownTicker';
import RichTextContent from '@/components/ui/RichTextContent';
import { linkPresentationService } from '@/lib/services/LinkPresentationService';
import AnimatedActionButton from '@/components/ui/AnimatedActionButton';
import ShareContentSheet from '@/components/sharing/ShareContentSheet';
import { useLikeSync } from '@/lib/hooks/useLikeSync';
import { formatCompactCount } from '@/lib/services/ViewTracker';

type PollCardSectionProps = {
  post: PostItem;
  isVisible?: boolean;
  shouldLoadVideo?: boolean;
  onCommentClick: (postId: string) => void;
  onPostDelete: (postId: string) => void;
  onAuthorBlocked: (userId: string) => void;
  onPostUpdate: (post: PostItem) => void;
};

const postService = PostService.getInstance();

function PollCardSection({ post, isVisible = false, shouldLoadVideo = true, onCommentClick, onPostDelete, onAuthorBlocked, onPostUpdate }: PollCardSectionProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { activeUserId: currentUserId } = useAppData();
  const postUrl = findFirstUrl(`${post.caption} ${post.description}`);
  const locationPresentation = useMemo(
    () => post.location ? linkPresentationService.presentLocation(post.location.name, post.location.address) : null,
    [post.location],
  );
  // Rapid taps stay consistent: one request at a time, the feed caches update once it settles.
  const { liked: isLiked, count: likeCount, toggle: toggleLike, like: likeFromDoubleTap } = useLikeSync({
    liked: Boolean(currentUserId && post.likedUserIds.includes(currentUserId)),
    count: post.stats.likes,
    send: (liked) => postService.toggleLike(post, currentUserId ?? '', liked),
    onSettled: ({ liked, count }) => {
      if (!currentUserId) return;
      const likedUserIds = liked
        ? Array.from(new Set([...post.likedUserIds, currentUserId]))
        : post.likedUserIds.filter((userId) => userId !== currentUserId);
      onPostUpdate({ ...post, stats: { ...post.stats, likes: count }, likedUserIds });
    },
    onError: (error) => console.error('[PollCardSection.handleLike]', error),
  });
  const [shareCount, setShareCount] = useState(post.stats.shares);
  const [hasShared, setHasShared] = useState(false);
  // Follow refreshed counts from the feed (the card can mount from an older cached copy).
  useEffect(() => {
    setShareCount(post.stats.shares);
  }, [post.stats.shares]);
  const [optionsVisible, setOptionsVisible] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [likesVisible, setLikesVisible] = useState(false);
  const [shareVisible, setShareVisible] = useState(false);
  const [feedback, setFeedback] = useState<{ title: string; message: string } | null>(null);
  const nowMs = useCountdownTicker(isVisible);

  const handleNavigateProfile = () => {
    if (post.user.userName) {
      router.push({ pathname: '/profile/[username]', params: { username: post.user.userName } });
    }
  };

  /** Heart button toggles; double-tap on the media only ever likes. */
  const handleLike = (source: 'button' | 'doubleTap') => {
    if (!currentUserId) return setFeedback({ title: 'Sign in required', message: 'Sign in to like posts.' });
    if (source === 'doubleTap') likeFromDoubleTap();
    else toggleLike();
  };

  const handleShared = async (): Promise<void> => {
    if (hasShared) return;
    try {
      const result = await postService.recordShare(post.id);
      setShareCount(result.shareCount);
      setHasShared(true);
      onPostUpdate({ ...post, stats: { ...post.stats, shares: result.shareCount } });
    } catch (error: unknown) {
      setFeedback({ title: 'Share count not updated', message: error instanceof Error ? error.message : 'Your poll was shared, but its count could not be refreshed.' });
    }
  };

  return (
    <>
    <View style={[feedCardContainerStyle, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={{ paddingHorizontal: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`View @${post.user.userName}'s profile`}
            onPress={handleNavigateProfile}
            style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}
          >
            <UserAvatar userId={post.user.id} profileImage={post.user.profileImage} firstName={post.user.firstName || post.user.userName} size={48} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}><Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{post.user.firstName} {post.user.lastName}</Text><IdentityBadges user={post.user} /></View>
              <Text style={{ marginTop: 2, color: colors.mutedText, fontSize: 13 }}>@{post.user.userName} · Poll</Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Poll options"
            onPress={() => setOptionsVisible(true)}
            hitSlop={{ top: 12, bottom: 12, left: 8, right: 12 }}
            style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginLeft: 4 }}
          >
            <Icon name="more-horizontal" size={21} color={colors.icon} />
          </TouchableOpacity>
        </View>

        {locationPresentation ? <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12 }}><Icon name={locationPresentation.isOnline ? 'link' : 'map-pin'} size={14} color="#10b981" /><Text numberOfLines={1} ellipsizeMode="tail" style={{ flex: 1, marginLeft: 5, color: colors.mutedText }}>{locationPresentation.detail ? `${locationPresentation.title} · ${locationPresentation.detail}` : locationPresentation.title}</Text></View> : null}
        {post.caption ? <RichTextContent content={post.caption} style={{ marginTop: 15, color: colors.text, fontSize: 18, lineHeight: 24, fontWeight: '700' }} /> : null}
        {post.description && post.description !== post.caption ? <RichTextContent content={post.description} style={{ marginTop: 7, color: colors.mutedText, lineHeight: 21 }} /> : null}
        {postUrl ? <PostLinkPreview url={postUrl} /> : null}
      </View>

      {post.media && post.media.length > 0 ? (
        <View style={{ marginTop: 12 }}>
          <ImageAndVideoPostSection media={post.media} isParentVisible={isVisible} shouldLoadVideo={shouldLoadVideo} onLike={() => handleLike('doubleTap')} />
        </View>
      ) : null}

      <View style={{ paddingHorizontal: 16 }}>
        <FeedPollBody post={post} currentUserId={currentUserId ?? null} nowMs={nowMs} onPostUpdate={onPostUpdate}
          onFeedback={(title, message) => setFeedback({ title, message })} />
        {post.hashtags.length > 0 ? <Text style={{ marginTop: 12, color: '#059669', fontWeight: '600' }}>{post.hashtags.map((tag) => `#${tag}`).join(' ')}</Text> : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, paddingTop: 13, borderTopWidth: 1, borderTopColor: colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <AnimatedActionButton feedback="like" accessibilityLabel={isLiked ? 'Unlike poll' : 'Like poll'} onPress={() => handleLike('button')} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}><Ionicons name={isLiked ? 'heart' : 'heart-outline'} size={23} color={isLiked ? '#ef4444' : colors.icon} /></AnimatedActionButton>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`View ${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`}
              onPress={() => setLikesVisible(true)}
              disabled={likeCount === 0}
              style={{ marginLeft: 7, marginRight: 22, paddingVertical: 6 }}
            >
              <Text style={{ color: isLiked ? '#ef4444' : colors.mutedText, fontWeight: '600' }}>{likeCount}</Text>
            </TouchableOpacity>
            <AnimatedActionButton feedback="comment" accessibilityLabel="Open poll comments" onPress={() => onCommentClick(post.id)} style={{ flexDirection: 'row', alignItems: 'center', marginRight: 22, paddingVertical: 6 }}><Icon name="message-circle" size={22} color={colors.icon} /><Text style={{ marginLeft: 7, color: colors.mutedText, fontWeight: '600' }}>{post.stats.comments}</Text></AnimatedActionButton>
            <AnimatedActionButton feedback="share" accessibilityLabel="Share poll" onPress={() => setShareVisible(true)} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}><Icon name="share-2" size={22} color={colors.icon} /><Text style={{ marginLeft: 7, color: colors.mutedText, fontWeight: '600' }}>{shareCount}</Text></AnimatedActionButton>
          </View>

          {likeCount > 0 ? (
            <TouchableOpacity
              onPress={() => setLikesVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={`View ${likeCount} ${likeCount === 1 ? 'like' : 'likes'}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}
            >
              {post.likedUsers && post.likedUsers.length > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {post.likedUsers.slice(0, 3).map((likedUser, idx) => (
                    <View
                      key={likedUser.id}
                      style={{
                        marginLeft: idx > 0 ? -10 : 0,
                        borderWidth: 2,
                        borderColor: colors.surface,
                        borderRadius: 12,
                        zIndex: 3 - idx,
                      }}
                    >
                      <UserAvatar userId={likedUser.id}
                        profileImage={likedUser.profileImage}
                        firstName={likedUser.firstName || likedUser.userName}
                        size={22}
                      />
                    </View>
                  ))}
                </View>
              ) : null}
              <Text style={{ fontSize: 13, color: colors.mutedText, fontWeight: '600' }}>
                {likeCount === 1 ? '1 like' : `${likeCount} likes`}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {currentUserId && currentUserId === post.userId && typeof post.stats.views === 'number' ? (
          <View
            accessible
            accessibilityLabel={`${post.stats.views} views, ${post.stats.reach ?? 0} accounts reached`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}
          >
            <Icon name="eye" size={14} color={colors.mutedText} />
            <Text style={{ fontSize: 12, color: colors.mutedText }}>
              {formatCompactCount(post.stats.views)} {post.stats.views === 1 ? 'view' : 'views'} · {formatCompactCount(post.stats.reach)} {(post.stats.reach ?? 0) === 1 ? 'account' : 'accounts'} reached
            </Text>
          </View>
        ) : null}
      </View>
      <PostOptionsSheet visible={optionsVisible} post={post} currentUserId={currentUserId ?? null} onClose={() => setOptionsVisible(false)} onDelete={onPostDelete} onBlock={onAuthorBlocked} onPostUpdate={onPostUpdate} onEditRequest={() => setEditModalVisible(true)} />
      <EditPostModal visible={editModalVisible} post={post} currentUserId={currentUserId ?? ''} onClose={() => setEditModalVisible(false)} onSaved={(updatedPost) => { onPostUpdate(updatedPost); setEditModalVisible(false); }} />
      <LikesModal visible={likesVisible} postId={post.id} origin={post.origin} onClose={() => setLikesVisible(false)} />
    </View>
    <CustomModal visible={feedback !== null} type="danger" title={feedback?.title ?? ''} message={feedback?.message ?? ''} onClose={() => setFeedback(null)} />
    <ShareContentSheet
      visible={shareVisible}
      currentUserId={currentUserId ?? ''}
      contentLabel="poll"
      title={post.caption || post.description || `Poll from @${post.user.userName}`}
      message={`${post.caption || post.description || `Vote in @${post.user.userName}'s poll on Ourlime`}\n\n${postService.getPostUrl(post.id)}`}
      url={postService.getPostUrl(post.id)}
      onClose={() => setShareVisible(false)}
      onShared={() => void handleShared()}
    />
    </>
  );
}

// Memoised: the feed re-renders on every scroll pause, and unchanged cards should not.
export default memo(PollCardSection);
