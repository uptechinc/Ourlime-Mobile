import { Platform, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import CustomVideoPlayer from '@/components/media/CustomVideoPlayer';
import { useHoldFeedPlayback } from '@/lib/store/useFeedPlaybackHoldStore';

export type PostViewerVideo = {
  url: string;
  /** Where the feed had got to, so the viewer carries on from there. */
  startSeconds: number;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
};

type PostVideoViewerProps = {
  /** The video to show, or null when the viewer is closed. */
  video: PostViewerVideo | null;
  onClose: () => void;
};

/** Full-screen viewer for a post's video, with sound. Opened by a single tap on a video in the feed. */
export default function PostVideoViewer({ video, onClose }: PostVideoViewerProps) {
  const insets = useSafeAreaInsets();
  // Inside an iOS modal the safe area can measure 0, which puts the close button under the clock (see PostPhotoViewer).
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === 'ios' ? 20 : 0);
  useHoldFeedPlayback(video !== null);

  return (
    <Modal visible={video !== null} animationType="fade" statusBarTranslucent onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: '#000000', paddingTop: topInset, paddingBottom: insets.bottom }}>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 12, paddingVertical: 8 }}>
          <TouchableOpacity
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close video"
            hitSlop={12}
            style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' }}
          >
            <X size={24} color="#ffffff" />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          {video ? (
            <CustomVideoPlayer
              url={video.url}
              loop
              startSeconds={video.startSeconds}
              trimStartSeconds={video.trimStartSeconds}
              trimEndSeconds={video.trimEndSeconds}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
