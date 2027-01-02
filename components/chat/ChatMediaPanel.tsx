import { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Image,
} from 'react-native';
import Modal from '@/components/ui/AppModal';
import Icon from 'react-native-vector-icons/Feather';
import type { FullMessage, Attachment } from '@/lib/messaging/MessagingService';
import { DocumentPreviewModal, formatFileSize, getAttachmentPreviewKind } from './DocumentPreviewModal';
import { ChatVideoThumbnail } from './ChatVideoViewer';
import SharedLinkCard from './SharedLinkCard';
import { toChatPhoto, type ChatPhoto } from '@/lib/messaging/chatPhoto';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useDeepLinkNavigation } from '@/lib/hooks/useDeepLinkNavigation';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';
import { sharedContentMessageService } from '@/lib/services/SharedContentMessageService';
import { getLocalStickerSource } from '@/assets/images/stickers/stickerMap';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type ChatMediaPanelProps = {
  visible: boolean;
  onClose: () => void;
  messages: FullMessage[];
  friendName: string;
  onImagePress: (photo: ChatPhoto) => void;
  /** Goes to the message something was sent in. */
  onJumpToMessage?: (messageId: string) => void;
};

type MediaTab = 'media' | 'documents' | 'links';

const URL_PATTERN = /https?:\/\/[^\s<]+/gi;

export function ChatMediaPanel({
  visible,
  onClose,
  messages,
  friendName,
  onImagePress,
  onJumpToMessage,
}: ChatMediaPanelProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { openLink } = useDeepLinkNavigation();
  const [activeTab, setActiveTab] = useState<MediaTab>('media');
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);

  const { mediaList, docList, linkList } = useMemo(() => {
    const media: { id: string; messageId?: string; url: string; isVideo?: boolean; isSticker?: boolean; attachment?: Attachment }[] = [];
    const docs: { id: string; messageId?: string; attachment: Attachment }[] = [];
    const links: { id: string; messageId?: string; url: string; label: string }[] = [];

    messages.forEach((msg) => {
      const msgId = msg.id ?? `${msg.timestamp?.seconds ?? Date.now()}`;

      // Attachment media / document
      if (msg.attachment) {
        const kind = getAttachmentPreviewKind(msg.attachment);
        const isImage = kind === 'image';
        const isVideo = kind === 'video';
        if (isImage || isVideo) {
          media.push({ id: `${msgId}-media`, messageId: msg.id, url: msg.attachment.url, isVideo, attachment: msg.attachment });
        } else {
          docs.push({ id: `${msgId}-doc`, messageId: msg.id, attachment: msg.attachment });
        }
      }

      // Sticker
      const stickerUrl = msg.stickerUrl ?? msg.stickerData?.stickerUrl;
      if (stickerUrl) {
        media.push({ id: `${msgId}-sticker`, messageId: msg.id, url: stickerUrl, isSticker: true });
      }

      // Voice note
      const audioUrl = msg.audioUrl ?? msg.voiceNoteData?.audioUrl;
      if (audioUrl) {
        docs.push({
          id: `${msgId}-vn`,
          messageId: msg.id,
          attachment: {
            url: audioUrl,
            fileName: /\.webm(\?|$)/i.test(decodeURIComponent(audioUrl)) ? 'Voice note.webm' : 'Voice note.m4a',
            fileType: /\.webm(\?|$)/i.test(decodeURIComponent(audioUrl)) ? 'audio/webm' : 'audio/mp4',
            fileSize: 0,
          },
        });
      }

      // Extracted URLs from text
      if (msg.message) {
        const matches = msg.message.match(URL_PATTERN);
        if (matches) {
          matches.forEach((url, index) => {
            const sharedContent = sharedContentMessageService.parse(url);
            links.push({
              id: `${msgId}-link-${index}`,
              messageId: msg.id,
              url,
              label: sharedContent?.summary ?? url,
            });
          });
        }
      }
    });

    return {
      mediaList: media.reverse(),
      docList: docs.reverse(),
      linkList: links.reverse(),
    };
  }, [messages]);

  return (
    <Modal visible={visible} animationType="none" transparent presentationStyle="overFullScreen" onRequestClose={onClose}>
      <SwipeDismissSurface visible={visible} onDismiss={onClose} handleColor={colors.border} accessibilityLabel="Swipe down to close media, links and files" style={{ flex: 1, backgroundColor: colors.surface, paddingTop: Math.max(50, insets.top) }}>
        {/* Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Back" style={{ width: 44, height: 44, marginLeft: -10, marginRight: 4, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="arrow-left" size={22} color={colors.icon} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.text }}>Media, links and files</Text>
            <Text numberOfLines={1} style={{ fontSize: 13, color: colors.mutedText }}>{friendName}</Text>
          </View>
        </View>

        {/* Tabs: Media | Documents | Links */}
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
          {[
            { key: 'media', label: `Media (${mediaList.length})`, icon: 'image' },
            { key: 'documents', label: `Docs (${docList.length})`, icon: 'file-text' },
            { key: 'links', label: `Links (${linkList.length})`, icon: 'link' },
          ].map(({ key, label, icon }) => {
            const isActive = activeTab === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => setActiveTab(key as MediaTab)}
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingVertical: 12,
                  borderBottomWidth: isActive ? 2 : 0,
                  borderBottomColor: '#10b981',
                  gap: 6,
                }}
              >
                <Icon name={icon} size={15} color={isActive ? colors.accent : colors.mutedText} />
                <Text style={{ fontSize: 13, fontWeight: isActive ? '700' : '500', color: isActive ? colors.accentText : colors.mutedText }}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Content View */}
        <ScrollView style={{ flex: 1, backgroundColor: colors.canvas }} contentContainerStyle={{ padding: 12 }}>
          {activeTab === 'media' && (
            mediaList.length === 0 ? (
              <EmptyState icon="image" title="No shared media" subtitle="Photos, videos, and stickers sent in chat will appear here." />
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {mediaList.map((item) => (
                  <View key={item.id} style={{ width: '31.5%', aspectRatio: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: item.isVideo ? '#0f172a' : '#e2e8f0' }}>
                  <TouchableOpacity
                    accessibilityRole="imagebutton"
                    accessibilityLabel={item.isVideo ? 'Open video' : item.isSticker ? 'Open sticker' : 'Open photo'}
                    onPress={() => (item.isVideo && item.attachment ? setPreviewAttachment(item.attachment) : onImagePress(toChatPhoto(item.url, item.attachment)))}
                    style={{ flex: 1 }}
                  >
                    {item.isVideo ? (
                      <ChatVideoThumbnail url={item.url} width={140} height={140} />
                    ) : item.isSticker ? (
                      // Stickers come from the app's own copies, like in the chat: the website saves them as /images/... paths.
                      <Image source={getLocalStickerSource(item.url) ?? { uri: item.url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                    ) : (
                      <Image source={{ uri: item.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    )}
                    {item.isVideo && (
                      <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.3)' }}>
                        <Icon name="play-circle" size={24} color="#ffffff" />
                      </View>
                    )}
                  </TouchableOpacity>
                  <JumpButton isOverPicture messageId={item.messageId} onJump={onJumpToMessage} />
                  </View>
                ))}
              </View>
            )
          )}

          {activeTab === 'documents' && (
            docList.length === 0 ? (
              <EmptyState icon="file-text" title="No shared documents" subtitle="Files and voice notes sent in chat will appear here." />
            ) : (
              docList.map(({ id, messageId, attachment }) => (
                <TouchableOpacity
                  key={id}
                  onPress={() => setPreviewAttachment(attachment)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: colors.surface,
                    padding: 12,
                    borderRadius: 14,
                    marginBottom: 8,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#dcfce7', alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                    <Icon name="file-text" size={20} color="#10b981" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '600', color: colors.text }} numberOfLines={1}>
                      {attachment.fileName}
                    </Text>
                    {attachment.fileSize > 0 && (
                      <Text style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                        {formatFileSize(attachment.fileSize)}
                      </Text>
                    )}
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ backgroundColor: colors.control, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#10b981' }}>Preview</Text>
                    </View>
                    <JumpButton messageId={messageId} onJump={onJumpToMessage} />
                  </View>
                </TouchableOpacity>
              ))
            )
          )}

          {activeTab === 'links' && (
            linkList.length === 0 ? (
              <EmptyState icon="link" title="No shared links" subtitle="Web links shared in conversation will appear here." />
            ) : (
              linkList.map((link) => (
                <View
                  key={link.id}
                  style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, padding: 10, borderRadius: 14, marginBottom: 8, borderWidth: 1, borderColor: colors.border }}
                >
                  <SharedLinkCard url={link.url} label={link.label} onOpen={() => void openLink(link.url)} />
                  <JumpButton messageId={link.messageId} onJump={onJumpToMessage} />
                </View>
              ))
            )
          )}
        </ScrollView>

        {/* Document Preview Modal */}
        <DocumentPreviewModal
          visible={Boolean(previewAttachment)}
          attachment={previewAttachment}
          onClose={() => setPreviewAttachment(null)}
        />
      </SwipeDismissSurface>
    </Modal>
  );
}

function JumpButton({ messageId, onJump, isOverPicture = false }: { messageId?: string; onJump?: (messageId: string) => void; isOverPicture?: boolean }) {
  const { colors } = useAppTheme();
  if (!messageId || !onJump) return null;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Go to message"
      hitSlop={6}
      onPress={() => onJump(messageId)}
      style={isOverPicture
        ? { position: 'absolute', right: 4, bottom: 4, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.6)' }
        : { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name="message-square" size={isOverPicture ? 15 : 18} color={isOverPicture ? '#ffffff' : colors.icon} />
    </TouchableOpacity>
  );
}

function EmptyState({ icon, title, subtitle }: { icon: string; title: string; subtitle: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 60 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
        <Icon name={icon} size={28} color="#94a3b8" />
      </View>
      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 4 }}>{title}</Text>
      <Text style={{ fontSize: 13, color: colors.mutedText, textAlign: 'center', paddingHorizontal: 32 }}>{subtitle}</Text>
    </View>
  );
}
