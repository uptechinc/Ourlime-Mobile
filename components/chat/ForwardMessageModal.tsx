import { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Modal,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import type { UserProfile } from '@/lib/services/AuthService';
import { messagingService, type FullMessage } from '@/lib/messaging/MessagingService';
import UserAvatar from '@/components/ui/UserAvatar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';
import AnimatedActionButton from '@/components/ui/AnimatedActionButton';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { messagingEligibilityService } from '@/lib/services/MessagingEligibilityService';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ForwardMessageModalProps = {
  visible: boolean;
  onClose: () => void;
  /** Oldest first. */
  messagesToForward: readonly FullMessage[];
  currentUserId: string;
  onForwardSuccess: (friendName: string) => void;
};

async function forwardMessage(friendId: string, source: FullMessage, senderId: string): Promise<void> {
  // Saved messages keep sticker and voice note fields flat (stickerUrl, audioUrl…), not nested, so rebuild them.
  const stickerUrl = source.stickerData?.stickerUrl ?? source.stickerUrl;
  const stickerData = source.stickerData ?? (stickerUrl ? {
    type: 'sticker' as const,
    stickerId: source.stickerId ?? '',
    stickerUrl,
    packId: source.packId ?? '',
    stickerWidth: source.stickerWidth ?? 160,
    stickerHeight: source.stickerHeight ?? 160,
  } : undefined);
  const audioUrl = source.voiceNoteData?.audioUrl ?? source.audioUrl;
  const voiceNoteData = source.voiceNoteData ?? (audioUrl ? { type: 'voiceNote' as const, audioUrl, audioDuration: source.audioDuration ?? 0 } : undefined);
  await messagingService.sendMessage(friendId, source.message ?? '', senderId, undefined, source.attachment, stickerData, voiceNoteData, true, {
    ...(source.location ? { location: source.location } : {}),
    ...(source.contact ? { contact: source.contact } : {}),
  });
}

export function ForwardMessageModal({
  visible,
  onClose,
  messagesToForward,
  currentUserId,
  onForwardSuccess,
}: ForwardMessageModalProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const [friends, setFriends] = useState<UserProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [sendingToId, setSendingToId] = useState<string | null>(null);
  /** What a friend already has, so trying again after a failure goes on where it stopped. */
  const sentRef = useRef(new Set<string>());

  useEffect(() => {
    if (!visible || !currentUserId) return;
    sentRef.current.clear();
    setIsLoading(true);

    const loadFriends = async () => {
      try {
        setFriends(await messagingService.fetchConversations(currentUserId));
      } catch (e) {
        console.error('[ForwardMessageModal] Error loading friends:', e);
      } finally {
        setIsLoading(false);
      }
    };
    void loadFriends();
  }, [visible, currentUserId]);

  const handleForwardTo = async (friend: UserProfile) => {
    if (messagesToForward.length === 0 || !currentUserId) return;
    setSendingToId(friend.uid);

    try {
      // One after the other, so they arrive in order.
      for (const message of messagesToForward) {
        const sentKey = `${friend.uid}:${messagingService.getMessageIdentity(message)}`;
        if (sentRef.current.has(sentKey)) continue;
        await forwardMessage(friend.uid, message, currentUserId);
        sentRef.current.add(sentKey);
      }
      void interactionFeedbackService.play('success');
      onForwardSuccess(`${friend.firstName} ${friend.lastName}`);
      onClose();
    } catch (e) {
      console.error('[ForwardMessageModal.handleForwardTo] Error:', e);
      toast.error(await messagingEligibilityService.refusalReason(e, friend.uid)
        ?? (messagesToForward.length === 1 ? 'The message could not be forwarded.' : 'Some messages could not be forwarded. Tap Send to try again.'));
    } finally {
      setSendingToId(null);
    }
  };

  const filteredFriends = friends.filter((f) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return `${f.firstName} ${f.lastName} ${f.userName}`.toLowerCase().includes(q);
  });

  return (
    <Modal visible={visible} animationType="none" transparent presentationStyle="overFullScreen" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: colors.modalScrim }} onPress={onClose} />

      <SwipeDismissSurface visible={visible} onDismiss={onClose} handleColor={colors.border} accessibilityLabel="Swipe down to close message forwarding" style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: colors.surface,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        maxHeight: '75%',
        paddingTop: 12,
        paddingBottom: insets.bottom,
      }}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text, flex: 1 }}>{messagesToForward.length > 1 ? `Forward ${messagesToForward.length} messages` : 'Forward Message'}</Text>
          <TouchableOpacity onPress={onClose} style={{ padding: 4 }} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="x" size={20} color={colors.mutedText} />
          </TouchableOpacity>
        </View>

        {/* Search */}
        <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.control, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
            <Icon name="search" size={16} color={colors.mutedText} style={{ marginRight: 8 }} />
            <TextInput
              style={{ flex: 1, fontSize: 14, color: colors.text }}
              placeholder="Search friends..."
              placeholderTextColor={colors.mutedText}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
            />
          </View>
        </View>

        {/* Friends list */}
        {isLoading ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <ActivityIndicator size="large" color="#10b981" />
          </View>
        ) : filteredFriends.length === 0 ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <Text style={{ color: colors.mutedText, fontSize: 14 }}>No friends found</Text>
          </View>
        ) : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}>
            {filteredFriends.map((friend) => {
              const isSending = sendingToId === friend.uid;
              return (
                // Only the Send button forwards: a tap on the row (or a scroll that lands on it while the list loads) sends nothing.
                <View
                  key={friend.uid}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: colors.surface,
                    paddingVertical: 10,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                  }}
                >
                  <UserAvatar userId={friend.uid} profileImage={friend.profilePicture} firstName={friend.firstName ?? 'U'} size={44} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                      {friend.firstName} {friend.lastName}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.mutedText }}>@{friend.userName}</Text>
                  </View>

                  <AnimatedActionButton
                    feedback="message"
                    accessibilityLabel={`Forward message to ${friend.firstName}`}
                    onPress={() => void handleForwardTo(friend)}
                    disabled={sendingToId !== null}
                    style={{ backgroundColor: '#10b981', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 7, opacity: sendingToId !== null && !isSending ? 0.5 : 1 }}
                  >
                    {isSending ? (
                      <ActivityIndicator size="small" color="#ffffff" />
                    ) : (
                      <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>Send</Text>
                    )}
                  </AnimatedActionButton>
                </View>
              );
            })}
          </ScrollView>
        )}
      </SwipeDismissSurface>
    </Modal>
  );
}
