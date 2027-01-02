import { Heart, Lock, MoreHorizontal, ShieldCheck, Users } from 'lucide-react-native';
import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import CachedImage from '@/components/ui/CachedImage';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ensureMediaUrl } from '@/lib/helpers/mediaUrl';
import type { CommunityCardModel, CommunityDirectoryViewMode } from '@/lib/types/community';
import { failedMediaUrls } from '@/lib/helpers/failedMediaUrls';
import SaveButton from '@/components/ui/SaveButton';
import UserAvatar from '@/components/ui/UserAvatar';

type CommunityCardProps = {
  community: CommunityCardModel;
  viewMode: CommunityDirectoryViewMode;
  busy: boolean;
  onOpen: (community: CommunityCardModel) => void;
  onMembershipAction: (community: CommunityCardModel) => void;
  onLeave: (community: CommunityCardModel) => void;
  onReport: (community: CommunityCardModel) => void;
};

const getActionLabel = (community: CommunityCardModel): string => {
  if (community.membershipState === 'banned') return 'Banned';
  if (community.membershipState === 'owner') return 'Owner';
  if (community.membershipState === 'member') return 'View';
  if (community.membershipState === 'pending') return 'Cancel request';
  if (community.membershipState === 'declined') return 'Request again';
  if (community.isPrivate) return 'Request access';
  return 'Join';
};

const getRoleLabel = (community: CommunityCardModel): string | null => {
  if (community.viewerRole === 'none') return null;
  return community.viewerRole.charAt(0).toUpperCase() + community.viewerRole.slice(1);
};

export default function CommunityCard({ community, viewMode, busy, onOpen, onMembershipAction, onLeave, onReport }: CommunityCardProps) {
  const { colors } = useAppTheme();
  // A cover that fails to load falls back to the icon instead of an empty block.
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const coverUrl = ensureMediaUrl(community.imageUrl);
  const showCover = Boolean(coverUrl) && failedImageUrl !== coverUrl && !failedMediaUrls.has(coverUrl);
  const isJoined = community.membershipState === 'member' || community.membershipState === 'owner';
  const isBanned = community.membershipState === 'banned';
  const isDisabled = busy || isBanned;
  const actionLabel = getActionLabel(community);
  const roleLabel = getRoleLabel(community);
  const handleAction = (): void => {
    if (isJoined) onOpen(community);
    else onMembershipAction(community);
  };

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={() => onOpen(community)}
      style={{ flex: 1, flexDirection: viewMode === 'list' ? 'row' : 'column', backgroundColor: colors.surface, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}
    >
      <View style={{ width: viewMode === 'list' ? 128 : '100%', height: viewMode === 'list' ? 190 : 142, backgroundColor: colors.control }}>
        {showCover ? <CachedImage uri={coverUrl} recyclingKey={`community-card-${community.id}-${coverUrl}`} style={{ width: '100%', height: '100%' }} contentFit="cover" onError={() => { failedMediaUrls.add(coverUrl); setFailedImageUrl(coverUrl); }} /> : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.successSurface }}><Users size={42} color={colors.accent} /></View>}
        <View style={{ position: 'absolute', top: 9, left: 9, flexDirection: 'row', gap: 5 }}>
          {community.categoryName ? <View style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: 'rgba(255,255,255,0.92)' }}><Text style={{ color: '#334155', fontSize: 9, fontWeight: '900', textTransform: 'uppercase' }}>{community.categoryName}</Text></View> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 4, backgroundColor: community.isPrivate ? '#fffbeb' : '#ecfdf5' }}><Lock size={9} color={community.isPrivate ? '#92400e' : '#047857'} /><Text style={{ marginLeft: 3, color: community.isPrivate ? '#92400e' : '#047857', fontSize: 9, fontWeight: '900' }}>{community.isPrivate ? 'Private' : 'Public'}</Text></View>
        </View>
        {community.permissions.canReport ? <TouchableOpacity accessibilityLabel="Community actions" onPress={(event) => { event.stopPropagation(); onReport(community); }} style={{ position: 'absolute', right: 8, top: 8, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.92)' }}><MoreHorizontal size={18} color="#475569" /></TouchableOpacity> : null}
        {/* A nested pressable takes the touch itself, so saving does not open the card. */}
        <SaveButton target={{ type: 'community', itemId: community.id, snapshot: { title: community.title, thumbnail: community.imageUrl || null, authorId: community.creatorId || null, subtitle: community.categoryName || null } }} variant="overlay" iconSize={18} style={{ position: 'absolute', right: 8, bottom: 8, width: 36, height: 36 }} />
      </View>
      <View style={{ flex: 1, padding: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}><Text numberOfLines={2} style={{ flexShrink: 1, fontSize: 17, lineHeight: 21, fontWeight: '900', color: colors.text }}>{community.title}</Text>{community.isVerified ? <ShieldCheck size={17} color="#3b82f6" style={{ marginLeft: 5 }} /> : null}{roleLabel ? <View style={{ marginLeft: 6, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.successSurface }}><Text style={{ color: colors.accentText, fontSize: 9, fontWeight: '900', textTransform: 'uppercase' }}>{roleLabel}</Text></View> : null}</View>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 7 }}>
              {community.creatorProfilePicture ? <CachedImage uri={community.creatorProfilePicture} recyclingKey={`community-creator-${community.creatorId}-${community.creatorProfilePicture}`} style={{ width: 24, height: 24, borderRadius: 12 }} contentFit="cover" /> : <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.successSurface }}><Text style={{ color: colors.accentText, fontWeight: '900', fontSize: 11 }}>{community.creatorName.charAt(0).toUpperCase()}</Text></View>}
              <Text numberOfLines={1} style={{ marginLeft: 7, flex: 1, color: colors.mutedText, fontSize: 11 }}>Created by <Text style={{ color: colors.accentText, fontWeight: '800' }}>{community.creatorName}</Text></Text>
            </View>
          </View>
        </View>
        <Text numberOfLines={viewMode === 'list' ? 3 : 2} style={{ minHeight: 39, marginTop: 10, color: colors.secondaryText, lineHeight: 19, fontSize: 13 }}>{community.description || 'No description has been added yet.'}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingTop: 11, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Users size={14} color="#3b82f6" /><Text style={{ marginLeft: 5, color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{community.memberCount.toLocaleString()}</Text>
          <Heart size={14} color="#ec4899" style={{ marginLeft: 15 }} /><Text style={{ marginLeft: 5, color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{community.likeCount.toLocaleString()}</Text>
          <Text style={{ marginLeft: 15, color: colors.mutedText, fontSize: 11 }}>{community.postCount.toLocaleString()} {community.postCount === 1 ? 'post' : 'posts'}</Text>
          <View style={{ flex: 1 }} />
          {community.topMembers.slice(0, 3).map((member, index) => <View key={member.userId} style={{ marginLeft: index === 0 ? 0 : -7, borderRadius: 13, borderWidth: 2, borderColor: colors.surface }}><UserAvatar userId={member.userId} profileImage={member.profilePicture} firstName={member.firstName || member.userName} size={23} /></View>)}
        </View>
        {community.friendMemberCount > 0 ? <Text style={{ marginTop: 8, color: colors.accentText, fontSize: 11, fontWeight: '700' }}>{community.friendMemberCount} {community.friendMemberCount === 1 ? 'friend is' : 'friends are'} here</Text> : null}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          {community.permissions.canLeave ? <TouchableOpacity disabled={busy} onPress={(event) => { event.stopPropagation(); onLeave(community); }} style={{ flex: 1, minHeight: 39, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.destructive }}><Text style={{ color: colors.destructiveText, fontWeight: '900', fontSize: 12 }}>Leave</Text></TouchableOpacity> : null}
          <TouchableOpacity disabled={isDisabled} onPress={(event) => { event.stopPropagation(); handleAction(); }} style={{ flex: 1.5, minHeight: 39, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: isDisabled ? colors.disabled : community.membershipState === 'pending' ? colors.warningSurface : colors.accent }}><Text style={{ color: isDisabled ? colors.disabledText : community.membershipState === 'pending' ? colors.warningText : colors.onAccent, fontWeight: '900', fontSize: 12 }}>{busy ? 'Updating…' : actionLabel}</Text></TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}
