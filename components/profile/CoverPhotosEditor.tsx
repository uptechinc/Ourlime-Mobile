import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ChevronLeft, ChevronRight, ImagePlus, Trash2 } from 'lucide-react-native';
import { toast } from 'sonner-native';
import CachedImage from '@/components/ui/CachedImage';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { MAX_COVER_IMAGES, profileMediaService, type ProfileCover } from '@/lib/services/ProfileMediaService';

type CoverPhotosEditorProps = {
  userId: string;
};

const TILE_WIDTH = 148;
const TILE_HEIGHT = 84;

/**
 * The owner's cover set: add a photo to the end (up to 10), remove one, or move one left or right.
 * Each change is saved straight away and shows on the website too.
 */
export default function CoverPhotosEditor({ userId }: CoverPhotosEditorProps) {
  const { colors } = useAppTheme();
  const [covers, setCovers] = useState<ProfileCover[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      const result = await profileMediaService.listCovers(userId);
      setCovers(result.covers);
    } catch (error: unknown) {
      console.error('[CoverPhotosEditor.load] Error:', error);
      toast.error('Your cover photos could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (id: string, action: () => Promise<void>, failure: string): Promise<void> => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(id);
    try {
      await action();
      await load();
    } catch (error: unknown) {
      console.error('[CoverPhotosEditor.run] Error:', error);
      toast.error(error instanceof Error && error.message.startsWith('You can have') ? error.message : failure);
    } finally {
      busyRef.current = false;
      setBusyId(null);
    }
  };

  const addCover = async (): Promise<void> => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      toast.error('Photo access is required to add a cover. You can enable it in device settings.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsEditing: true, aspect: [16, 9] });
    const uri = result.canceled ? undefined : result.assets[0]?.uri;
    if (!uri) return;
    await run('add', async () => { await profileMediaService.uploadAndAssign(userId, uri, 'cover'); }, 'The cover photo could not be added.');
  };

  const atLimit = covers.length >= MAX_COVER_IMAGES;

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: colors.secondaryText, fontSize: 13, fontWeight: '700' }}>Cover Photos</Text>
        <Text style={{ color: colors.mutedText, fontSize: 12 }}>{covers.length} / {MAX_COVER_IMAGES}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 2 }}>
        {loading ? (
          [0, 1].map((placeholder) => <Skeleton key={`cover-skeleton-${placeholder}`} width={TILE_WIDTH} height={TILE_HEIGHT + 40} borderRadius={12} />)
        ) : covers.map((cover, index) => {
          const busy = busyId === cover.id;
          return (
            <View key={cover.id} style={{ width: TILE_WIDTH, gap: 6 }} accessibilityLabel={`Cover photo ${index + 1} of ${covers.length}`}>
              <View style={{ width: TILE_WIDTH, height: TILE_HEIGHT, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
                <CachedImage uri={cover.imageUrl} style={{ width: '100%', height: '100%' }} />
                <View style={{ position: 'absolute', top: 6, left: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2 }}>
                  <Text style={{ color: '#ffffff', fontSize: 11, fontWeight: '800' }}>{index + 1}</Text>
                </View>
                {busy ? <View style={{ ...absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.35)' }}><ActivityIndicator color="#ffffff" /></View> : null}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <TouchableOpacity
                  onPress={() => void run(cover.id, () => profileMediaService.moveCover(userId, cover.id, -1), 'The cover could not be moved.')}
                  disabled={index === 0 || busyId !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Move cover photo ${index + 1} left`}
                  style={[iconButton, { backgroundColor: colors.control, opacity: index === 0 ? 0.4 : 1 }]}
                >
                  <ChevronLeft size={18} color={colors.icon} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void run(cover.id, () => profileMediaService.removeCover(userId, cover.id), 'The cover could not be removed.')}
                  disabled={busyId !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove cover photo ${index + 1}`}
                  style={[iconButton, { backgroundColor: colors.control }]}
                >
                  <Trash2 size={16} color="#dc2626" />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void run(cover.id, () => profileMediaService.moveCover(userId, cover.id, 1), 'The cover could not be moved.')}
                  disabled={index === covers.length - 1 || busyId !== null}
                  accessibilityRole="button"
                  accessibilityLabel={`Move cover photo ${index + 1} right`}
                  style={[iconButton, { backgroundColor: colors.control, opacity: index === covers.length - 1 ? 0.4 : 1 }]}
                >
                  <ChevronRight size={18} color={colors.icon} />
                </TouchableOpacity>
              </View>
            </View>
          );
        })}
        {!loading && !atLimit ? (
          <TouchableOpacity
            onPress={() => void addCover()}
            disabled={busyId !== null}
            accessibilityRole="button"
            accessibilityLabel="Add cover photo"
            style={{ width: TILE_WIDTH, height: TILE_HEIGHT, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center', gap: 4 }}
          >
            {busyId === 'add' ? <ActivityIndicator color={colors.accent} /> : <ImagePlus size={22} color={colors.mutedText} />}
            <Text style={{ color: colors.mutedText, fontSize: 12, fontWeight: '700' }}>{busyId === 'add' ? 'Uploading…' : 'Add cover'}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
      <Text style={{ color: colors.mutedText, fontSize: 12 }}>
        {atLimit ? `You have ${MAX_COVER_IMAGES} covers. Remove one to add another.` : 'Visitors swipe through your covers in this order.'}
      </Text>
    </View>
  );
}

const absoluteFill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
const iconButton = { width: 40, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' } as const;
