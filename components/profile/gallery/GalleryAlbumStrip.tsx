import { useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FolderPlus, Images, Lock, Users } from 'lucide-react-native';
import CachedImage from '@/components/ui/CachedImage';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { GALLERY_PRIVACY_LABELS } from '@/lib/helpers/galleryItems';
import type { GalleryAlbum } from '@/lib/types/profileGallery';

type GalleryAlbumStripProps = {
  albums: GalleryAlbum[];
  isOwner: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  onOpen: (albumId: string) => void;
  onCreate: () => void;
};

const TILE = 132;

function AlbumTile({ album, isOwner, onOpen }: { album: GalleryAlbum; isOwner: boolean; onOpen: () => void }) {
  const { colors } = useAppTheme();
  const [failedCover, setFailedCover] = useState('');
  const PrivacyIcon = album.privacy === 'private' ? Lock : album.privacy === 'friends' ? Users : null;
  return (
    <TouchableOpacity onPress={onOpen} accessibilityRole="button" accessibilityLabel={`Album ${album.name}, ${album.itemCount} ${album.itemCount === 1 ? 'item' : 'items'}${isOwner ? `, ${GALLERY_PRIVACY_LABELS[album.privacy]}` : ''}`} style={{ width: TILE, gap: 6 }}>
      <View style={[styles.cover, { backgroundColor: colors.control, borderColor: colors.border }]}>
        {album.coverUrl && failedCover !== album.coverUrl ? <CachedImage uri={album.coverUrl} style={{ width: '100%', height: '100%' }} onError={() => setFailedCover(album.coverUrl)} /> : <Images size={28} color={colors.mutedText} />}
        {isOwner && PrivacyIcon ? <View style={styles.privacy}><PrivacyIcon size={12} color="#ffffff" /></View> : null}
      </View>
      <View>
        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>{album.name}</Text>
        <Text style={{ color: colors.mutedText, fontSize: 12 }}>{`${album.itemCount} ${album.itemCount === 1 ? 'item' : 'items'}`}</Text>
      </View>
    </TouchableOpacity>
  );
}

/** The member's albums in a row, with a tile for a new one on their own profile. */
export default function GalleryAlbumStrip({ albums, isOwner, hasMore, isLoadingMore, onLoadMore, onOpen, onCreate }: GalleryAlbumStripProps) {
  const { colors } = useAppTheme();
  if (!isOwner && albums.length === 0) return null;
  return (
    <View style={{ paddingTop: 16, gap: 10 }}>
      <Text accessibilityRole="header" style={{ paddingHorizontal: 16, color: colors.text, fontSize: 16, fontWeight: '800' }}>Albums</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
        {isOwner ? (
          <TouchableOpacity onPress={onCreate} accessibilityRole="button" accessibilityLabel="Create a new album" style={[styles.cover, { borderStyle: 'dashed', borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.control, gap: 6 }]}>
            <FolderPlus size={24} color={colors.mutedText} />
            <Text style={{ color: colors.mutedText, fontSize: 12, fontWeight: '700' }}>New Album</Text>
          </TouchableOpacity>
        ) : null}
        {albums.map((album) => <AlbumTile key={album.id} album={album} isOwner={isOwner} onOpen={() => onOpen(album.id)} />)}
        {hasMore ? (
          <TouchableOpacity onPress={onLoadMore} disabled={isLoadingMore} accessibilityRole="button" accessibilityLabel="Load more albums" style={[styles.cover, { borderColor: colors.border, backgroundColor: colors.control }]}>
            {isLoadingMore ? <ActivityIndicator color={colors.accent} /> : <Text style={{ color: colors.accentText, fontWeight: '700' }}>Load more</Text>}
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { width: TILE, height: TILE, borderRadius: 14, borderWidth: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  privacy: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0, 0, 0, 0.6)', alignItems: 'center', justifyContent: 'center' },
});
