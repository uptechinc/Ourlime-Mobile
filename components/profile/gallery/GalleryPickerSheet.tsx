import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import ReadableColumn from '@/components/ui/ReadableColumn';
import Modal from '@/components/ui/SafeAreaModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { toMediaEntry } from '@/lib/helpers/galleryItems';
import { getGalleryColumns, getGridTileWidth } from '@/lib/helpers/responsiveLayout';
import { useContentWidth } from '@/lib/hooks/useContentWidth';
import type { GalleryMedia } from '@/lib/types/profileGallery';
import GalleryTile from './GalleryTile';

type GalleryPickerSheetProps = {
  visible: boolean;
  /** Saved photos and videos that are not in the album yet. */
  media: GalleryMedia[];
  /** How many more the album can hold. */
  room: number;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  onClose: () => void;
  /** Throws when they cannot be added. */
  onAdd: (mediaIds: string[]) => Promise<void>;
};

const PADDING = 16;
const GAP = 8;

function PickerGrid({ media, room, selectedIds, onToggle }: Pick<GalleryPickerSheetProps, 'media' | 'room'> & { selectedIds: string[]; onToggle: (mediaId: string) => void }) {
  const width = useContentWidth();
  const size = getGridTileWidth(width, getGalleryColumns(width), PADDING, GAP);
  return (
    <View style={{ padding: PADDING, flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
      {media.map((item) => {
        const isSelected = selectedIds.includes(item.id);
        return <GalleryTile key={item.id} entry={toMediaEntry(item)} size={size} isSelected={isSelected} isDisabled={!isSelected && selectedIds.length >= room} onPress={() => onToggle(item.id)} accessibilityLabel={`${item.type === 'video' ? 'Video' : 'Photo'} ${item.fileName}`.trim()} />;
      })}
    </View>
  );
}

/** Chooses photos already in the gallery to put in an album. */
export default function GalleryPickerSheet({ visible, media, room, hasMore, isLoadingMore, onLoadMore, onClose, onAdd }: GalleryPickerSheetProps) {
  const { colors } = useAppTheme();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    setSelectedIds([]);
    setError('');
  }, [visible]);

  const toggle = (mediaId: string): void => setSelectedIds((current) => (current.includes(mediaId) ? current.filter((id) => id !== mediaId) : [...current, mediaId]));

  const handleAdd = async (): Promise<void> => {
    if (saving || selectedIds.length === 0) return;
    setSaving(true);
    setError('');
    try {
      await onAdd(selectedIds);
      onClose();
    } catch (addError: unknown) {
      console.error('[GalleryPickerSheet.handleAdd] Error:', addError);
      setError('They could not be added. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => { if (!saving) onClose(); }}><ReadableColumn>
      <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.canvas }}>
        <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
          <TouchableOpacity onPress={onClose} disabled={saving} accessibilityRole="button" accessibilityLabel="Close" style={{ padding: 6 }}><X size={22} color={colors.text} /></TouchableOpacity>
          <Text accessibilityRole="header" style={{ flex: 1, textAlign: 'center', color: colors.text, fontSize: 17, fontWeight: '900' }}>Add from gallery</Text>
          <View style={{ width: 34 }} />
        </View>
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          {media.length === 0 ? <Text style={{ color: colors.mutedText, textAlign: 'center', padding: 32 }}>{hasMore ? 'Load more to find other photos.' : 'Everything in your gallery is already in this album.'}</Text> : <PickerGrid media={media} room={room} selectedIds={selectedIds} onToggle={toggle} />}
          {hasMore ? (
            <TouchableOpacity onPress={onLoadMore} disabled={isLoadingMore} accessibilityRole="button" style={styles.loadMore}>
              {isLoadingMore ? <ActivityIndicator color={colors.accent} /> : <Text style={{ color: colors.accentText, fontWeight: '700' }}>Load more</Text>}
            </TouchableOpacity>
          ) : null}
        </ScrollView>
        <View style={{ padding: 16, gap: 8, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
          {error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.destructiveText, fontWeight: '700' }}>{error}</Text> : null}
          <TouchableOpacity onPress={() => void handleAdd()} disabled={saving || selectedIds.length === 0} accessibilityRole="button" accessibilityState={{ disabled: saving || selectedIds.length === 0 }} style={[styles.addButton, { backgroundColor: colors.accent, opacity: saving || selectedIds.length === 0 ? 0.5 : 1 }]}>
            {saving ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontWeight: '900' }}>{selectedIds.length > 0 ? `Add ${selectedIds.length}` : 'Choose photos or videos'}</Text>}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </ReadableColumn></Modal>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  loadMore: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  addButton: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
