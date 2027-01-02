import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { Image as ExpoImage } from 'expo-image';
import { Download, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getLocalStickerSource } from '@/assets/images/stickers/stickerMap';
import AppToastHost from '@/components/ui/AppToastHost';
import type { ChatPhoto } from '@/lib/messaging/chatPhoto';
import { saveChatFile } from '@/lib/messaging/saveChatFile';

/** One photo or sticker of a chat over the whole screen. */
export default function ChatPhotoViewer({ photo, onClose }: { photo: ChatPhoto; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [isSaving, setIsSaving] = useState(false);
  // Stickers that ship with the app open from the bundle; there is nothing to save.
  const stickerSource = getLocalStickerSource(photo.url);
  const handleSave = async (): Promise<void> => {
    setIsSaving(true);
    await saveChatFile(photo);
    setIsSaving(false);
  };
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View accessibilityViewIsModal style={styles.viewer}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <ExpoImage accessibilityLabel="Photo" pointerEvents="none" source={stickerSource ?? { uri: photo.url }} style={styles.image} contentFit="contain" cachePolicy="memory-disk" transition={0} />
        <View style={[styles.buttons, { top: insets.top + 8 }]}>
          {stickerSource ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel="Save photo" accessibilityState={{ busy: isSaving }} disabled={isSaving} onPress={() => void handleSave()} style={styles.button}>
              {isSaving ? <ActivityIndicator color="#ffffff" /> : <Download size={24} color="#ffffff" />}
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} style={styles.button}><X size={26} color="#ffffff" /></Pressable>
        </View>
      </View>
      <AppToastHost isInSheet />
    </Modal>
  );
}

const styles = StyleSheet.create({
  viewer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.92)' },
  image: { width: '100%', height: '80%' },
  buttons: { position: 'absolute', right: 12, flexDirection: 'row', gap: 8 },
  button: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
