import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import { Image } from 'expo-image';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { PostMediaService, type CropPreset, type PendingImageCrop } from '@/lib/services/PostMediaService';
import type { PostMediaDraft } from '@/lib/services/PostService';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';
import { CROP_CENTRE, cropArea, cropFrame, dragCrop, type CropPosition } from '@/lib/utils/cropArea';

type MediaCropModalProps = {
  pending: PendingImageCrop;
  queueLength: number;
  onCancel: () => void;
  onComplete: (media: PostMediaDraft) => void;
  /** The only shape allowed, when there is nothing to choose. */
  fixedPreset?: CropPreset;
};

const MAX_FRAME_HEIGHT = 520;
const FRAME_BORDER = 2;
const mediaService = PostMediaService.getInstance();
const presets: { value: CropPreset; label: string }[] = [
  { value: 'fit', label: 'Fit' },
  { value: 'portrait', label: '4:5' },
  { value: 'square', label: '1:1' },
  { value: 'landscape', label: '1.91:1' },
];

export default function MediaCropModal({ pending, queueLength, onCancel, onComplete, fixedPreset }: MediaCropModalProps) {
  const insets = useSafeAreaInsets();
  const [preset, setPreset] = useState<CropPreset>(fixedPreset ?? 'fit');
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  // Kept with the photo it belongs to: the next photo in the queue starts in the middle again.
  const [chosen, setChosen] = useState<{ uri: string; position: CropPosition }>({ uri: pending.asset.uri, position: CROP_CENTRE });
  const position = chosen.uri === pending.asset.uri ? chosen.position : CROP_CENTRE;

  const getAspectRatio = (p: CropPreset) => {
    if (p === 'square') return 1;
    if (p === 'portrait') return 4 / 5;
    if (p === 'landscape') return 1.91;
    const w = pending.asset.width || 1;
    const h = pending.asset.height || 1;
    return w / h;
  };

  const photo = { width: pending.asset.width || 1, height: pending.asset.height || 1 };
  const aspect = getAspectRatio(preset);
  const frame = cropFrame(aspect, Math.max(0, availableWidth - FRAME_BORDER * 2), MAX_FRAME_HEIGHT);
  const area = cropArea(photo, aspect, zoom, position);
  const canDrag = !saving && (photo.width - area.width >= 1 || photo.height - area.height >= 1);
  // The whole photo at the size that fills the frame without zoom, then moved so that the kept part is in the frame.
  const pointsPerPixel = frame.width / area.width;
  const photoWidth = photo.width * (pointsPerPixel / zoom);
  const photoHeight = photo.height * (pointsPerPixel / zoom);
  const shiftX = (photo.width / 2 - area.originX - area.width / 2) * pointsPerPixel;
  const shiftY = (photo.height / 2 - area.originY - area.height / 2) * pointsPerPixel;

  const moveBy = (start: CropPosition, x: number, y: number): void => {
    if (frame.width > 0) setChosen({ uri: pending.asset.uri, position: dragCrop(start, { x, y }, photo, frame.width, aspect, zoom) });
  };
  // What the gesture handlers (made once) read.
  const dragRef = useRef({ canDrag, position, moveBy });
  dragRef.current = { canDrag, position, moveBy };
  const startRef = useRef(position);
  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => dragRef.current.canDrag,
    onMoveShouldSetPanResponder: () => dragRef.current.canDrag,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: () => { startRef.current = dragRef.current.position; setIsDragging(true); },
    onPanResponderMove: (_event, gesture) => dragRef.current.moveBy(startRef.current, gesture.dx, gesture.dy),
    onPanResponderRelease: () => setIsDragging(false),
    onPanResponderTerminate: () => setIsDragging(false),
  }), []);
  // The same with a screen reader: each action moves the photo by a tenth of the frame.
  const step = frame.width / 10;
  const steps: Record<string, CropPosition> = { left: { x: step, y: 0 }, right: { x: -step, y: 0 }, up: { x: 0, y: step }, down: { x: 0, y: -step } };

  const handleSave = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    setHasFailed(false);
    try {
      const cropped = await mediaService.cropImage(pending, preset, zoom, position);
      onComplete(cropped);
    } catch (error) {
      console.error('[MediaCropModal] Error cropping image:', error);
      setHasFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent presentationStyle="overFullScreen" animationType="none" onRequestClose={onCancel}>
      <SwipeDismissSurface visible isFullBleed onDismiss={onCancel} handleColor="#475569" disabled={saving} accessibilityLabel="Swipe down to close media crop" style={{ flex: 1, backgroundColor: '#111827' }}>
      <SafeAreaView /* discipline-exempt safe-area-edges: the swipe surface applies the top inset */ style={{ flex: 1, backgroundColor: '#111827' }} edges={['left', 'right']}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: 16 }}>
          <TouchableOpacity onPress={onCancel} disabled={saving} style={{ padding: 8 }}>
            <Icon name="x" size={24} color="#ffffff" />
          </TouchableOpacity>
          <Text style={{ flex: 1, color: '#ffffff', textAlign: 'center', fontSize: 18, fontWeight: '700' }}>
            Crop photo {queueLength > 1 ? `(${queueLength} left)` : ''}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Finish cropping photo"
            onPress={() => void handleSave()}
            disabled={saving}
            style={{ minWidth: 68, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#10b981', opacity: saving ? 0.7 : 1 }}
          >
            {saving ? <ActivityIndicator size="small" color="#ffffff" /> : <Text style={{ color: '#ffffff', fontWeight: '800' }}>Finish</Text>}
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingBottom: 20 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          scrollEnabled={!isDragging}
        >
        <View onLayout={(event) => setAvailableWidth(event.nativeEvent.layout.width)} style={{ flexGrow: 1, minHeight: 220, alignItems: 'center', justifyContent: 'center', marginVertical: 8 }}>
          <View
            {...panResponder.panHandlers}
            accessible
            accessibilityRole="image"
            accessibilityLabel={canDrag ? 'Photo. Drag it to choose the part to keep.' : 'Photo'}
            accessibilityActions={canDrag ? [{ name: 'left', label: 'Show more of the left' }, { name: 'right', label: 'Show more of the right' }, { name: 'up', label: 'Show more of the top' }, { name: 'down', label: 'Show more of the bottom' }] : []}
            onAccessibilityAction={(event) => { const move = steps[event.nativeEvent.actionName]; if (move) moveBy(position, move.x, move.y); }}
            style={{
              width: frame.width + FRAME_BORDER * 2,
              height: frame.height + FRAME_BORDER * 2,
              overflow: 'hidden',
              borderRadius: 18,
              backgroundColor: '#000000',
              borderWidth: FRAME_BORDER,
              borderColor: '#10b981',
            }}
          >
            {/* expo-image decodes a downscaled copy off the main thread, so switching ratios stays instant even for
                full-resolution camera photos (the built-in Image re-decoded the whole bitmap on every change). */}
            <Image
              source={{ uri: pending.asset.uri }}
              contentFit="cover"
              transition={0}
              style={{
                position: 'absolute',
                left: (frame.width - photoWidth) / 2,
                top: (frame.height - photoHeight) / 2,
                width: photoWidth,
                height: photoHeight,
                transform: [{ translateX: shiftX }, { translateY: shiftY }, { scale: zoom }],
              }}
            />
          </View>
          {canDrag ? <Text style={{ color: '#d1d5db', fontSize: 13, marginTop: 8 }}>Drag the photo to choose the part to keep</Text> : null}
        </View>

        <View style={{ paddingHorizontal: 2 }}>
          {fixedPreset ? null : <View style={{ flexDirection: 'row', justifyContent: 'center', marginBottom: 16 }}>
            {presets.map((item) => (
              <TouchableOpacity
                key={item.value}
                onPress={() => setPreset(item.value)}
                style={{
                  marginHorizontal: 4,
                  paddingHorizontal: 14,
                  paddingVertical: 9,
                  borderRadius: 18,
                  backgroundColor: preset === item.value ? '#10b981' : '#374151',
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: '700' }}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>}
          {hasFailed ? <Text accessibilityRole="alert" style={{ color: '#fca5a5', textAlign: 'center', fontWeight: '700', marginBottom: 12 }}>This photo could not be cropped. Please try again.</Text> : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Zoom out" onPress={() => setZoom((value) => Math.max(1, Number((value - 0.25).toFixed(2))))} style={{ padding: 12 }}>
              <Icon name="minus-circle" size={28} color="#ffffff" />
            </TouchableOpacity>
            <Text style={{ minWidth: 100, textAlign: 'center', color: '#ffffff', fontWeight: '700' }}>Zoom {zoom.toFixed(2)}x</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Zoom in" onPress={() => setZoom((value) => Math.min(3, Number((value + 0.25).toFixed(2))))} style={{ padding: 12 }}>
              <Icon name="plus-circle" size={28} color="#ffffff" />
            </TouchableOpacity>
          </View>

        </View>
        </ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: Math.max(insets.bottom, Platform.OS === 'android' ? 48 : 12), backgroundColor: '#111827' }}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Finish cropping photo" onPress={() => void handleSave()} disabled={saving} style={{ height: 50, borderRadius: 15, backgroundColor: '#10b981', alignItems: 'center', justifyContent: 'center', opacity: saving ? 0.7 : 1 }}>
            {saving ? <ActivityIndicator color="#ffffff" /> : <Text style={{ color: '#ffffff', fontWeight: '800' }}>{queueLength > 1 ? 'Finish and crop next' : 'Finish'}</Text>}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
      </SwipeDismissSurface>
    </Modal>
  );
}
