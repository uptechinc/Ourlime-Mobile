import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { Play } from 'lucide-react-native';
import MessageText from '@/components/chat/MessageText';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';

type AlbumItem = Pick<GroupTimelineMessage, 'id' | 'message' | 'attachment'>;
type AlbumContentProps = {
  album: readonly AlbumItem[];
  isOwn: boolean;
  onOpen: (index: number) => void;
  onLongPress?: () => void;
};

const SHOWN = 4;
const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const;
const isVideo = (message: AlbumItem): boolean => /^video\//i.test(message.attachment?.fileType ?? '');

/** Photos and videos sent together, as one block of up to four with the number of the rest on the last. */
export default function AlbumContent({ album, isOwn, onOpen, onLongPress }: AlbumContentProps) {
  const { colors } = useAppTheme();
  const shown = album.slice(0, SHOWN);
  const hidden = album.length - SHOWN;
  const caption = album.map((message) => message.message.trim()).filter(Boolean).join('\n');
  return (
    <View style={styles.album}>
      <View style={styles.grid}>
        {shown.map((message, index) => {
          const isLast = index === SHOWN - 1 && hidden > 0;
          return (
            <Pressable
              key={message.id}
              accessibilityRole="imagebutton"
              accessibilityLabel={`${isVideo(message) ? 'Video' : 'Photo'} ${index + 1} of ${album.length}${isLast ? `, and ${hidden} more` : ''}`}
              onPress={() => onOpen(index)}
              onLongPress={onLongPress}
              // Three pictures: the first one is wide.
              style={[styles.tile, { backgroundColor: isOwn ? 'rgba(0,0,0,0.2)' : colors.control }, shown.length === 3 && index === 0 ? styles.wide : null]}
            >
              {isVideo(message)
                ? <View style={styles.video}><Play size={28} color="#ffffff" fill="#ffffff" /></View>
                : <ExpoImage source={{ uri: message.attachment?.url }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" recyclingKey={message.id} transition={0} />}
              {isLast ? <View style={styles.more}><Text style={styles.moreText}>+{hidden}</Text></View> : null}
            </Pressable>
          );
        })}
      </View>
      {caption ? <MessageText text={caption} color={isOwn ? '#ffffff' : colors.text} linkColor={isOwn ? '#ffffff' : colors.accentText} onLongPress={onLongPress} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  album: { width: 252, maxWidth: '100%', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tile: { width: '49%', flexGrow: 1, height: 122, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  wide: { width: '100%' },
  video: { ...FILL, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1f2937' },
  more: { ...FILL, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.55)' },
  moreText: { color: '#ffffff', fontSize: 22, fontWeight: '800' },
});
