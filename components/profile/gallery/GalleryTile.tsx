import { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ChatVideoThumbnail } from '@/components/chat/ChatVideoViewer';
import CachedImage from '@/components/ui/CachedImage';
import type { GalleryEntry } from '@/lib/types/profileGallery';

type GalleryTileProps = {
  entry: Pick<GalleryEntry, 'key' | 'type' | 'url' | 'thumbnailUrl'>;
  size: number;
  onPress: () => void;
  accessibilityLabel: string;
  /** Left out outside selection mode. */
  isSelected?: boolean;
  isDisabled?: boolean;
};

/** One square photo or video of the gallery. */
export default function GalleryTile({ entry, size, onPress, accessibilityLabel, isSelected, isDisabled = false }: GalleryTileProps) {
  const [hasFailed, setHasFailed] = useState(false);
  const isVideo = entry.type === 'video';
  const imageUrl = isVideo ? entry.thumbnailUrl : entry.url;
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole={isSelected === undefined ? 'imagebutton' : 'checkbox'}
      accessibilityState={{ disabled: isDisabled, ...(isSelected === undefined ? {} : { checked: isSelected }) }}
      accessibilityLabel={accessibilityLabel}
      style={[styles.tile, { width: size, height: size, opacity: isDisabled ? 0.45 : 1 }]}
    >
      {imageUrl && !hasFailed ? (
        <CachedImage uri={imageUrl} style={styles.image} recyclingKey={entry.key} onError={() => setHasFailed(true)} />
      ) : isVideo ? (
        <ChatVideoThumbnail url={entry.url} width={size} height={size} />
      ) : (
        <View style={styles.missing}><Ionicons name="image-outline" size={26} color="#94a3b8" /></View>
      )}
      {isVideo ? <View style={styles.videoBadge}><Ionicons name="play" size={12} color="#ffffff" /></View> : null}
      {isSelected === undefined ? null : (
        <View style={[styles.check, isSelected ? styles.checked : null]}>{isSelected ? <Ionicons name="checkmark" size={15} color="#ffffff" /> : null}</View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#0f172a' },
  image: { width: '100%', height: '100%' },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  videoBadge: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0, 0, 0, 0.6)', justifyContent: 'center', alignItems: 'center' },
  check: { position: 'absolute', top: 6, left: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#ffffff', backgroundColor: 'rgba(0, 0, 0, 0.35)', alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: '#047857' },
});
