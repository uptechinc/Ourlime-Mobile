import { useEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode, RefObject } from 'react';
import { ActivityIndicator, Platform, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Modal from '@/components/ui/AppModal';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewProps } from 'react-native';
import { jsx as createNativeElement } from 'react/jsx-runtime';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Download, FileText, ImageIcon, ImageMinus, Trash2, X } from 'lucide-react-native';
import { toast } from 'sonner-native';
import CustomVideoPlayer from '@/components/media/CustomVideoPlayer';
import ZoomablePhoto from '@/components/media/ZoomablePhoto';
import AppToastHost from '@/components/ui/AppToastHost';
import CustomModal from '@/components/ui/CustomModal';
import { galleryDownloadFile } from '@/lib/helpers/galleryItems';
import { chatFileShareService } from '@/lib/services/ChatFileShareService';
import { galleryLibraryService } from '@/lib/services/GalleryLibraryService';
import { useHoldFeedPlayback } from '@/lib/store/useFeedPlaybackHoldStore';
import { afterModalClose } from '@/lib/utils/afterModalClose';
import type { GalleryEntry } from '@/lib/types/profileGallery';

type GalleryMediaViewerProps = {
  entries: GalleryEntry[];
  /** The item to open on, or null when the viewer is closed. */
  initialIndex: number | null;
  onClose: () => void;
  onOpenPost?: (postId: string) => void;
  /** The owner's own gallery: shows Delete on saved items. Called after the item is gone. */
  onDeleted?: (mediaId: string) => void;
  /** The owner's own album. Both throw when the change cannot be saved. */
  onSetCover?: (entry: GalleryEntry) => Promise<void>;
  onRemoveFromAlbum?: (entry: GalleryEntry) => Promise<void>;
};

type PagerScrollViewProps = ScrollViewProps & { scrollRef: RefObject<ScrollView | null> };

/** ScrollView made with the plain JSX runtime: NativeWind's wrapper drops ScrollView refs in this app. */
function PagerScrollView({ scrollRef, ...props }: PagerScrollViewProps) {
  return createNativeElement(ScrollView, { ...props, ref: scrollRef }) as ReactElement<ScrollViewProps>;
}

type ViewerActionProps = { label: string; icon: ReactNode; onPress: () => void; isBusy: boolean; disabled: boolean };

function ViewerAction({ label, icon, onPress, isBusy, disabled }: ViewerActionProps) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, busy: isBusy }} style={{ minWidth: 64, minHeight: 48, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', gap: 4, opacity: disabled && !isBusy ? 0.5 : 1 }}>
      {isBusy ? <ActivityIndicator size="small" color="#ffffff" /> : icon}
      <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
  );
}

const BAR_HEIGHT = 64;

/** Full-screen photos and videos of a gallery or album, with what the viewer may do with each one. */
export default function GalleryMediaViewer({ entries, initialIndex, onClose, onOpenPost, onDeleted, onSetCover, onRemoveFromAlbum }: GalleryMediaViewerProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Inside an iOS modal the safe area can measure 0, which puts the close button under the clock (see PostPhotoViewer).
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === 'ios' ? 20 : 0);
  const bottomInset = Math.max(insets.bottom, 12);
  const scrollRef = useRef<ScrollView>(null);
  const [index, setIndex] = useState(initialIndex ?? 0);
  const [busyAction, setBusyAction] = useState<'save' | 'cover' | 'remove' | 'delete' | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ mediaId: string; message: string } | null>(null);
  const visible = initialIndex !== null && entries.length > 0;
  const current = entries[Math.min(index, entries.length - 1)];
  useHoldFeedPlayback(visible);

  useEffect(() => {
    if (initialIndex === null) return;
    setIndex(initialIndex);
    setDeleteTarget(null);
    // Wait a frame so the pager has its width before jumping to the tapped item.
    const frame = requestAnimationFrame(() => scrollRef.current?.scrollTo({ x: initialIndex * width, animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [initialIndex, width]);

  const run = async (action: 'save' | 'cover' | 'remove' | 'delete', work: () => Promise<void>, failure: string): Promise<void> => {
    if (busyAction) return;
    setBusyAction(action);
    try {
      await work();
    } catch (error: unknown) {
      console.error('[GalleryMediaViewer.run] Error:', error);
      toast.error(failure);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSave = (entry: GalleryEntry): Promise<void> => run('save', async () => {
    const { fileName, mimeType } = galleryDownloadFile(entry);
    await chatFileShareService.share(entry.url, fileName, mimeType);
  }, 'The file could not be downloaded. Please try again.');

  const handleAskDelete = (mediaId: string): Promise<void> => run('delete', async () => {
    const albumNames = await galleryLibraryService.getAlbumNamesUsing(mediaId).catch((error: unknown): string[] => {
      console.error('[GalleryMediaViewer.handleAskDelete] Error:', error);
      return [];
    });
    setDeleteTarget({
      mediaId,
      message: albumNames.length > 0
        ? `It is also in ${albumNames.length === 1 ? `the album "${albumNames[0]}"` : `${albumNames.length} albums`} and will be removed there too. This cannot be undone.`
        : 'It will be removed from your gallery. This cannot be undone.',
    });
  }, 'Please try again.');

  const handleDelete = (): Promise<void> => run('delete', async () => {
    if (!deleteTarget) return;
    await galleryLibraryService.deleteMedia(deleteTarget.mediaId);
    setDeleteTarget(null);
    // On an iPhone the viewer cannot close while the question above it is still closing.
    afterModalClose(() => {
      onClose();
      onDeleted?.(deleteTarget.mediaId);
    });
    toast.success('Deleted from your gallery');
  }, 'It could not be deleted. Please try again.');

  const openPost = (postId: string): void => {
    onClose();
    afterModalClose(() => onOpenPost?.(postId));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent presentationStyle="overFullScreen" onRequestClose={onClose}>
      {/* Gestures inside a modal need their own root view on Android. */}
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000000' }}>
        <PagerScrollView
          scrollRef={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(event: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.round(event.nativeEvent.contentOffset.x / width))}
          contentOffset={{ x: (initialIndex ?? 0) * width, y: 0 }}
        >
          {entries.map((entry, entryIndex) => {
            // Only the items beside the open one are loaded; only the open video plays.
            if (Math.abs(entryIndex - index) > 1) return <View key={entry.key} style={{ width, height }} />;
            if (entry.type === 'image') return <ZoomablePhoto key={entry.key} uri={entry.url} width={width} height={height} accessibilityLabel={`Photo ${entryIndex + 1} of ${entries.length}`} />;
            return (
              <View key={entry.key} style={{ width, height, paddingTop: topInset + 60, paddingBottom: bottomInset + BAR_HEIGHT }}>
                {visible && entryIndex === index ? <CustomVideoPlayer url={entry.url} loop /> : null}
              </View>
            );
          })}
        </PagerScrollView>

        <View style={{ position: 'absolute', top: topInset + 8, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 }} pointerEvents="box-none">
          <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)' }}>
            <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13 }}>{`${Math.min(index + 1, entries.length)} / ${entries.length}`}</Text>
          </View>
          <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={16} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' }}>
            <X size={24} color="#ffffff" />
          </TouchableOpacity>
        </View>

        {current ? (
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: BAR_HEIGHT, paddingBottom: bottomInset, paddingTop: 8, flexDirection: 'row', justifyContent: 'center', gap: 10, backgroundColor: 'rgba(0,0,0,0.55)' }}>
            <ViewerAction label="Download" icon={<Download size={20} color="#ffffff" />} onPress={() => void handleSave(current)} isBusy={busyAction === 'save'} disabled={busyAction !== null} />
            {current.postId && onOpenPost ? <ViewerAction label="View post" icon={<FileText size={20} color="#ffffff" />} onPress={() => openPost(current.postId ?? '')} isBusy={false} disabled={busyAction !== null} /> : null}
            {onSetCover ? <ViewerAction label="Set as cover" icon={<ImageIcon size={20} color="#ffffff" />} onPress={() => void run('cover', async () => { await onSetCover(current); toast.success('Album cover changed'); }, 'The cover could not be changed. Please try again.')} isBusy={busyAction === 'cover'} disabled={busyAction !== null} /> : null}
            {onRemoveFromAlbum ? <ViewerAction label="Remove" icon={<ImageMinus size={20} color="#ffffff" />} onPress={() => void run('remove', async () => { await onRemoveFromAlbum(current); onClose(); toast.success('Removed from the album'); }, 'It could not be removed. Please try again.')} isBusy={busyAction === 'remove'} disabled={busyAction !== null} /> : null}
            {onDeleted && current.mediaId ? <ViewerAction label="Delete" icon={<Trash2 size={20} color="#fca5a5" />} onPress={() => void handleAskDelete(current.mediaId ?? '')} isBusy={busyAction === 'delete'} disabled={busyAction !== null} /> : null}
          </View>
        ) : null}

        <CustomModal
          visible={deleteTarget !== null}
          type="danger"
          title={current?.type === 'video' ? 'Delete this video?' : 'Delete this photo?'}
          message={deleteTarget?.message ?? ''}
          confirmText="Delete"
          cancelText="Cancel"
          isLoading={busyAction === 'delete'}
          onConfirm={() => void handleDelete()}
          onClose={() => { if (busyAction !== 'delete') setDeleteTarget(null); }}
        />
        <AppToastHost isInSheet />
      </GestureHandlerRootView>
    </Modal>
  );
}
