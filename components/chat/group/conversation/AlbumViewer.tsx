import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { Play, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ChatVideoViewer from '@/components/chat/ChatVideoViewer';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { Attachment } from '@/lib/messaging/MessagingService';

type AlbumViewerProps = { messages: readonly Pick<GroupTimelineMessage, 'id' | 'message' | 'attachment'>[]; index: number; onSaveVideo: (attachment: Attachment) => void; onClose: () => void };

/** An album over the whole screen: swipe from one photo to the next. */
export default function AlbumViewer({ messages, index, onSaveVideo, onClose }: AlbumViewerProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(index);
  // Opened from inside this window: iOS does not show one window while another one closes.
  const [video, setVideo] = useState<Attachment | null>(null);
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
          onMomentumScrollEnd={(event) => setCurrent(Math.round(event.nativeEvent.contentOffset.x / width))}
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
        <Pressable accessibilityRole="button" accessibilityLabel="Close album" onPress={onClose} style={[styles.close, { top: insets.top + 8 }]}><X size={26} color="#ffffff" /></Pressable>
      </View>
      {video ? <ChatVideoViewer url={video.url} title={video.fileName} onClose={() => setVideo(null)} onSave={() => onSaveVideo(video)} /> : null}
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
  close: { position: 'absolute', right: 12, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
