import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { Image as ExpoImage } from 'expo-image';
import { Download, Ellipsis, Play, X, type LucideIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ChatVideoViewer from '@/components/chat/ChatVideoViewer';
import AppToastHost from '@/components/ui/AppToastHost';
import { saveChatFile } from '@/lib/messaging/saveChatFile';
import { afterModalClose } from '@/lib/utils/afterModalClose';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { Attachment } from '@/lib/messaging/MessagingService';

/** What can be done with the photo in view alone. */
export type AlbumPhotoAction = { key: string; label: string; Icon: LucideIcon; isDanger?: boolean; onPress: () => void };

type AlbumViewerProps = {
  messages: readonly Pick<GroupTimelineMessage, 'id' | 'message' | 'attachment'>[];
  index: number;
  actionsOf?: (messageId: string) => AlbumPhotoAction[];
  onClose: () => void;
};

/** An album over the whole screen: swipe from one photo to the next. */
export default function AlbumViewer({ messages, index, actionsOf, onClose }: AlbumViewerProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(index);
  // Opened from inside this window: iOS does not show one window while another one closes.
  const [video, setVideo] = useState<Attachment | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const shown = messages[Math.min(current, messages.length - 1)];
  const actions = shown && actionsOf ? actionsOf(shown.id) : [];
  const handleSave = async (attachment: Attachment): Promise<void> => {
    setIsSaving(true);
    await saveChatFile(attachment);
    setIsSaving(false);
  };
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View accessibilityViewIsModal style={styles.viewer}>
        <FlatList
          data={messages}
          keyExtractor={(message) => message.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={index}
          getItemLayout={(_data, position) => ({ length: width, offset: width * position, index: position })}
          onMomentumScrollEnd={(event) => { setCurrent(Math.round(event.nativeEvent.contentOffset.x / width)); setIsMenuOpen(false); }}
          renderItem={({ item, index: position }) => {
            const { attachment } = item;
            if (!attachment) return <View style={{ width, height }} />;
            return (
              <View style={[styles.page, { width, height }]}>
                {/^video\//i.test(attachment.fileType) ? (
                  <Pressable accessibilityRole="button" accessibilityLabel={`Play video ${position + 1} of ${messages.length}`} onPress={() => setVideo(attachment)} style={styles.play}><Play size={40} color="#ffffff" fill="#ffffff" /></Pressable>
                ) : <ExpoImage accessibilityLabel={`Photo ${position + 1} of ${messages.length}`} source={{ uri: attachment.url }} style={styles.image} contentFit="contain" cachePolicy="memory-disk" transition={0} />}
                {item.message.trim() ? <Text style={[styles.caption, { bottom: insets.bottom + 24 }]}>{item.message}</Text> : null}
              </View>
            );
          }}
        />
        <Text accessibilityLiveRegion="polite" accessibilityLabel={`${current + 1} of ${messages.length}`} style={[styles.count, { top: insets.top + 20 }]}>{`${current + 1} of ${messages.length}`}</Text>
        <View style={[styles.start, { top: insets.top + 8 }]}>
          {actions.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="Options for this photo" accessibilityState={{ expanded: isMenuOpen }} onPress={() => setIsMenuOpen((isOpen) => !isOpen)} style={styles.button}><Ellipsis size={24} color="#ffffff" /></Pressable> : null}
        </View>
        <View style={[styles.end, { top: insets.top + 8 }]}>
          {shown?.attachment ? (
            <Pressable accessibilityRole="button" accessibilityLabel={/^video\//i.test(shown.attachment.fileType) ? 'Save video' : 'Save photo'} accessibilityState={{ busy: isSaving }} disabled={isSaving} onPress={() => { if (shown.attachment) void handleSave(shown.attachment); }} style={styles.button}>
              {isSaving ? <ActivityIndicator color="#ffffff" /> : <Download size={24} color="#ffffff" />}
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Close album" onPress={onClose} style={styles.button}><X size={26} color="#ffffff" /></Pressable>
        </View>
        {isMenuOpen && actions.length > 0 ? (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="Close options" onPress={() => setIsMenuOpen(false)} style={StyleSheet.absoluteFill} />
            <View style={[styles.menu, { top: insets.top + 60 }]}>
              {actions.map(({ key, label, Icon, isDanger, onPress }) => (
                <Pressable key={key} accessibilityRole="button" onPress={() => { onClose(); afterModalClose(onPress); }} style={styles.menuRow}>
                  <Icon size={20} color={isDanger ? '#fca5a5' : '#ffffff'} />
                  <Text style={[styles.menuText, isDanger ? { color: '#fca5a5' } : null]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </View>
      {video ? <ChatVideoViewer url={video.url} title={video.fileName} onClose={() => setVideo(null)} onSave={() => void handleSave(video)} /> : null}
      <AppToastHost isInSheet />
    </Modal>
  );
}

const styles = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  page: { alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '80%' },
  play: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.2)' },
  caption: { position: 'absolute', left: 16, right: 16, color: '#ffffff', fontSize: 15, lineHeight: 21, textAlign: 'center' },
  count: { position: 'absolute', alignSelf: 'center', color: '#ffffff', fontSize: 15, fontWeight: '700' },
  start: { position: 'absolute', left: 12 },
  end: { position: 'absolute', right: 12, flexDirection: 'row', gap: 4 },
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  menu: { position: 'absolute', left: 12, minWidth: 200, borderRadius: 14, paddingVertical: 6, backgroundColor: '#1f2937' },
  menuRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  menuText: { color: '#ffffff', fontSize: 16 },
});
