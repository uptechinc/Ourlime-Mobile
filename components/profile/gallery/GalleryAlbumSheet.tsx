import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ImagePlus, Pencil, Trash2, Upload, X } from 'lucide-react-native';
import { toast } from 'sonner-native';
import AppToastHost from '@/components/ui/AppToastHost';
import CustomModal from '@/components/ui/CustomModal';
import ReadableColumn from '@/components/ui/ReadableColumn';
import Modal from '@/components/ui/SafeAreaModal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { GALLERY_MAX_ITEMS, GALLERY_PRIVACY_LABELS, toMediaEntry } from '@/lib/helpers/galleryItems';
import { getGalleryColumns, getGridTileWidth } from '@/lib/helpers/responsiveLayout';
import { useContentWidth } from '@/lib/hooks/useContentWidth';
import { useGalleryUpload } from '@/lib/hooks/useGalleryUpload';
import { galleryLibraryService } from '@/lib/services/GalleryLibraryService';
import { afterModalClose } from '@/lib/utils/afterModalClose';
import type { GalleryAlbum, GalleryAlbumItem, GalleryMedia } from '@/lib/types/profileGallery';
import GalleryAlbumFormSheet from './GalleryAlbumFormSheet';
import GalleryMediaViewer from './GalleryMediaViewer';
import GalleryPickerSheet from './GalleryPickerSheet';
import GalleryTile from './GalleryTile';

type GalleryAlbumSheetProps = {
  /** The open album, or null when closed. */
  album: GalleryAlbum | null;
  ownerId: string;
  isOwner: boolean;
  savedMedia: GalleryMedia[];
  hasMoreMedia: boolean;
  isLoadingMedia: boolean;
  onLoadMoreMedia: () => void;
  /** Reloads the gallery behind the sheet after a change. */
  onChanged: () => Promise<void>;
  onClose: () => void;
};

const PADDING = 16;
const GAP = 8;
const SKELETON_KEYS = ['a', 'b', 'c', 'd', 'e', 'f'] as const;

function AlbumAction({ label, icon, onPress, disabled }: { label: string; icon: ReactNode; onPress: () => void; disabled: boolean }) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} style={[styles.action, { backgroundColor: colors.control, opacity: disabled ? 0.5 : 1 }]}>
      {icon}
      <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
  );
}

function AlbumGrid({ items, isLoading, onOpen }: { items: GalleryAlbumItem[]; isLoading: boolean; onOpen: (index: number) => void }) {
  const width = useContentWidth();
  const size = getGridTileWidth(width, getGalleryColumns(width), PADDING, GAP);
  return (
    <View style={{ paddingHorizontal: PADDING, flexDirection: 'row', flexWrap: 'wrap', gap: GAP }} accessibilityLabel={isLoading ? 'Loading album' : undefined}>
      {isLoading
        ? SKELETON_KEYS.map((key) => <Skeleton key={key} width={size} height={size} borderRadius={12} />)
        : items.map((item, index) => <GalleryTile key={item.relationshipId} entry={toMediaEntry(item)} size={size} onPress={() => onOpen(index)} accessibilityLabel={item.type === 'video' ? 'Open video' : 'View photo full screen'} />)}
    </View>
  );
}

/** One album: its photos and videos, and for its owner adding, removing, choosing the cover, editing and deleting. */
export default function GalleryAlbumSheet({ album, ownerId, isOwner, savedMedia, hasMoreMedia, isLoadingMedia, onLoadMoreMedia, onChanged, onClose }: GalleryAlbumSheetProps) {
  const { colors } = useAppTheme();
  const [items, setItems] = useState<GalleryAlbumItem[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const requestRef = useRef(0);
  const albumId = album?.id ?? '';

  const load = useCallback(async (): Promise<void> => {
    const request = ++requestRef.current;
    if (!albumId) return;
    setHasFailed(false);
    try {
      const loaded = await galleryLibraryService.getAlbumItems(albumId);
      if (requestRef.current === request) setItems(loaded);
    } catch (error: unknown) {
      console.error('[GalleryAlbumSheet.load] Error:', error);
      if (requestRef.current === request) setHasFailed(true);
    }
  }, [albumId]);

  useEffect(() => {
    setItems(null);
    setViewerIndex(null);
    setPickerOpen(false);
    setEditOpen(false);
    setConfirmDelete(false);
    void load();
  }, [load]);

  const refreshAll = async (): Promise<void> => {
    await Promise.all([load(), onChanged()]);
  };
  const { upload, progress } = useGalleryUpload(ownerId, refreshAll);
  const shown = items ?? [];
  const room = GALLERY_MAX_ITEMS - shown.length;
  const idsInAlbum = new Set(shown.map((item) => item.id));
  const isBusy = progress !== null || deleting;
  const canChange = isOwner && items !== null;

  const handleDelete = async (): Promise<void> => {
    if (!album || deleting) return;
    setDeleting(true);
    try {
      await galleryLibraryService.deleteAlbum(album.id);
      setConfirmDelete(false);
      // On an iPhone the album cannot close while the question above it is still closing.
      afterModalClose(onClose);
      toast.success('Album deleted');
      await onChanged();
    } catch (error: unknown) {
      console.error('[GalleryAlbumSheet.handleDelete] Error:', error);
      toast.error('The album could not be deleted. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const relationshipOf = (key: string): GalleryAlbumItem | undefined => shown.find((item) => toMediaEntry(item).key === key);

  return (
    <Modal visible={album !== null} animationType="slide" onRequestClose={() => { if (!isBusy) onClose(); }}>
      <GestureHandlerRootView style={{ flex: 1 }}><ReadableColumn>
        <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.canvas }}>
          <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
            <TouchableOpacity onPress={onClose} disabled={isBusy} accessibilityRole="button" accessibilityLabel="Close album" style={{ padding: 6 }}><X size={22} color={colors.text} /></TouchableOpacity>
            <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, textAlign: 'center', color: colors.text, fontSize: 17, fontWeight: '900' }}>{album?.name ?? ''}</Text>
            <View style={{ width: 34 }} />
          </View>
          <ScrollView contentContainerStyle={{ paddingVertical: 16, gap: 14, paddingBottom: 60 }}>
            <View style={{ paddingHorizontal: PADDING, gap: 4 }}>
              {album?.description ? <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{album.description}</Text> : null}
              <Text style={{ color: colors.mutedText, fontSize: 13 }}>
                {`${items ? shown.length : album?.itemCount ?? 0} ${(items ? shown.length : album?.itemCount) === 1 ? 'item' : 'items'}${album && isOwner ? ` · ${GALLERY_PRIVACY_LABELS[album.privacy]}` : ''}`}
              </Text>
            </View>
            {canChange ? (
              <View style={{ paddingHorizontal: PADDING, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <AlbumAction label="Upload" icon={<Upload size={16} color={colors.icon} />} onPress={() => void upload({ id: albumId, itemCount: shown.length })} disabled={isBusy || room <= 0} />
                <AlbumAction label="Add from gallery" icon={<ImagePlus size={16} color={colors.icon} />} onPress={() => setPickerOpen(true)} disabled={isBusy || room <= 0} />
                <AlbumAction label="Edit" icon={<Pencil size={16} color={colors.icon} />} onPress={() => setEditOpen(true)} disabled={isBusy} />
                <AlbumAction label="Delete" icon={<Trash2 size={16} color={colors.destructiveText} />} onPress={() => setConfirmDelete(true)} disabled={isBusy} />
              </View>
            ) : null}
            {canChange && room <= 0 ? <Text style={{ paddingHorizontal: PADDING, color: colors.mutedText, fontSize: 12 }}>{`This album is full (${GALLERY_MAX_ITEMS} items).`}</Text> : null}
            {progress ? (
              <View accessibilityLiveRegion="polite" style={{ paddingHorizontal: PADDING, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="small" color={colors.accent} />
                <Text style={{ color: colors.secondaryText, fontWeight: '600' }}>{`Uploading ${Math.min(progress.done + 1, progress.total)} of ${progress.total}`}</Text>
              </View>
            ) : null}
            {hasFailed && items === null ? (
              <View style={styles.centered}>
                <Text style={{ color: colors.destructiveText, textAlign: 'center' }}>This album could not be opened.</Text>
                <TouchableOpacity onPress={() => void load()} accessibilityRole="button" style={[styles.retry, { backgroundColor: colors.accent }]}><Text style={{ color: colors.onAccent, fontWeight: '700' }}>Retry</Text></TouchableOpacity>
              </View>
            ) : items !== null && shown.length === 0 ? (
              <Text style={{ color: colors.mutedText, textAlign: 'center', paddingVertical: 32, paddingHorizontal: 24 }}>{isOwner ? 'This album is empty. Upload photos or add some from your gallery.' : 'This album is empty.'}</Text>
            ) : (
              <AlbumGrid items={shown} isLoading={items === null} onOpen={setViewerIndex} />
            )}
          </ScrollView>
        </SafeAreaView>

        <GalleryMediaViewer
          entries={shown.map(toMediaEntry)}
          initialIndex={viewerIndex}
          onClose={() => setViewerIndex(null)}
          onSetCover={isOwner ? async (entry) => {
            if (!entry.mediaId) return;
            await galleryLibraryService.setAlbumCover(albumId, entry.mediaId);
            await onChanged();
          } : undefined}
          onRemoveFromAlbum={isOwner ? async (entry) => {
            const item = relationshipOf(entry.key);
            if (!item) return;
            await galleryLibraryService.removeFromAlbum(albumId, [item.relationshipId]);
            setItems((current) => current?.filter((candidate) => candidate.relationshipId !== item.relationshipId) ?? null);
            void onChanged();
          } : undefined}
        />
        <GalleryPickerSheet
          visible={pickerOpen}
          media={savedMedia.filter((media) => !idsInAlbum.has(media.id))}
          room={room}
          hasMore={hasMoreMedia}
          isLoadingMore={isLoadingMedia}
          onLoadMore={onLoadMoreMedia}
          onClose={() => setPickerOpen(false)}
          onAdd={async (mediaIds) => {
            await galleryLibraryService.addToAlbum(albumId, mediaIds);
            await refreshAll();
          }}
        />
        <GalleryAlbumFormSheet
          visible={editOpen && album !== null}
          initialValues={album ? { name: album.name, description: album.description, privacy: album.privacy } : null}
          onClose={() => setEditOpen(false)}
          onSubmit={async (values) => {
            await galleryLibraryService.updateAlbum(albumId, values);
            await onChanged();
          }}
        />
        <CustomModal
          visible={confirmDelete}
          type="danger"
          title="Delete album?"
          message="Your photos stay in your gallery."
          confirmText="Delete"
          cancelText="Cancel"
          isLoading={deleting}
          onConfirm={() => void handleDelete()}
          onClose={() => { if (!deleting) setConfirmDelete(false); }}
        />
        <AppToastHost isInSheet />
      </ReadableColumn></GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  action: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 6 },
  centered: { paddingVertical: 32, paddingHorizontal: 24, alignItems: 'center' },
  retry: { marginTop: 12, minHeight: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
