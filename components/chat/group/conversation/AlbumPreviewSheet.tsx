import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { Play, X } from 'lucide-react-native';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { PreparedChatFile } from '@/lib/messaging/prepareChatFile';
import { GROUP_CHAT_LIMITS } from '@/lib/types/groupChat';

type AlbumPreviewSheetProps = {
  files: readonly PreparedChatFile[];
  isPreparing: boolean;
  /** What was already typed in the message box. */
  startCaption: string;
  onRemove: (uri: string) => void;
  onSend: (caption: string) => void;
  onClose: () => void;
};

/** The chosen photos and videos before they are sent as one album. Mount it only while there are any. */
export default function AlbumPreviewSheet({ files, isPreparing, startCaption, onRemove, onSend, onClose }: AlbumPreviewSheetProps) {
  const { colors } = useAppTheme();
  const [caption, setCaption] = useState(startCaption);
  return (
    <PickerSheet visible isTall title={isPreparing ? 'Preparing photos…' : `Send ${files.length} ${files.length === 1 ? 'file' : 'files'}`} actionLabel={isPreparing ? undefined : 'Send'} isActionDisabled={files.length === 0} onAction={() => onSend(caption.trim())} onClose={onClose}>
      {isPreparing ? <ActivityIndicator accessibilityLabel="Preparing the photos" color={colors.accent} style={styles.loading} /> : (
        <>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.grid}>
            {files.map((file, index) => (
              <View key={file.uri} style={[styles.tile, { backgroundColor: colors.control }]}>
                {file.kind === 'video' ? <Play size={28} color={colors.icon} /> : <ExpoImage accessibilityLabel={`Photo ${index + 1}`} source={{ uri: file.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />}
                {file.kind === 'video' ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12 }}>Video</Text> : null}
                <Pressable accessibilityRole="button" accessibilityLabel={`Leave out ${file.kind === 'video' ? 'video' : 'photo'} ${index + 1}`} onPress={() => onRemove(file.uri)} style={styles.remove}>
                  <View style={styles.removeMark}><X size={16} color="#ffffff" /></View>
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <TextInput value={caption} onChangeText={setCaption} multiline maxLength={GROUP_CHAT_LIMITS.messageLength} placeholder="Add a caption" placeholderTextColor={colors.mutedText} accessibilityLabel="Caption" style={[styles.caption, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
        </>
      )}
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: 48 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  tile: { width: '31%', aspectRatio: 1, borderRadius: 12, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', top: 0, right: 0, width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'flex-start', padding: 6 },
  removeMark: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.65)' },
  caption: { minHeight: 48, maxHeight: 120, marginHorizontal: 16, marginTop: 8, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
});
