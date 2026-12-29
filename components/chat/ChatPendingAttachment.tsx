import { Image, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { formatFileSize } from '@/components/chat/DocumentPreviewModal';
import CustomVideoPlayer from '@/components/media/CustomVideoPlayer';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { PendingChatAttachment } from '@/lib/hooks/useChatAttachment';

type ChatPendingAttachmentProps = {
    pending: PendingChatAttachment;
    uploadProgress: number | null;
    isSending: boolean;
    onTrim: () => void;
    onRemove: () => void;
    onCancelUpload: () => void;
};

/** The photo, video or file waiting above the message box, with its upload progress. */
export default function ChatPendingAttachment({ pending, uploadProgress, isSending, onTrim, onRemove, onCancelUpload }: ChatPendingAttachmentProps) {
    const { colors, isDark } = useAppTheme();
    return (
        <>
            {/* Pending photo / video preview */}
            {pending.type === 'video' || pending.type === 'image' ? (
                <View style={{ height: 220, backgroundColor: '#000000', borderTopWidth: 2, borderTopColor: '#10b981' }}>
                    {pending.type === 'video' ? (
                        <CustomVideoPlayer key={pending.uri} url={pending.uri} autoPlay={false} showSpeed={false} />
                    ) : (
                        <Image source={{ uri: pending.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                    )}
                </View>
            ) : null}

            {/* Pending Attachment Preview Banner */}
            <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: isDark ? colors.control : '#f0fdf4',
                borderTopWidth: 2,
                borderTopColor: '#10b981',
                paddingHorizontal: 14,
                paddingVertical: 10,
            }}>
                {pending.type === 'image' ? (
                    <Image source={{ uri: pending.uri }} style={{ width: 44, height: 44, borderRadius: 8, marginRight: 10 }} />
                ) : pending.type === 'video' ? (
                    <View style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#dcfce7', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                        <Icon name="video" size={20} color="#10b981" />
                    </View>
                ) : (
                    <View style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#dcfce7', alignItems: 'center', justifyContent: 'center', marginRight: 10 }}>
                        <Icon name="file-text" size={20} color="#10b981" />
                    </View>
                )}
                <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }} numberOfLines={1}>
                        {pending.fileName}
                    </Text>
                    <Text style={{ fontSize: 11, color: '#10b981', fontWeight: '600' }}>
                        {uploadProgress !== null
                            ? `Uploading… ${uploadProgress}%`
                            // Uploaded; the message itself is being saved. Not "Ready": a second tap would do nothing.
                            : isSending
                            ? 'Sending…'
                            : `${formatFileSize(pending.sizeBytes)} · ${pending.type === 'video' ? 'Video ready' : 'Ready'} — tap Send to upload`}
                    </Text>
                    {uploadProgress !== null ? (
                        <View style={{ height: 3, borderRadius: 2, backgroundColor: colors.border, marginTop: 4, overflow: 'hidden' }}>
                            <View style={{ width: `${uploadProgress}%`, height: 3, backgroundColor: '#10b981' }} />
                        </View>
                    ) : null}
                </View>
                {pending.type === 'video' && uploadProgress === null && !isSending ? (
                    <TouchableOpacity
                        accessibilityLabel="Trim video"
                        accessibilityRole="button"
                        onPress={onTrim}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: colors.control, marginRight: 4 }}
                    >
                        <Icon name="scissors" size={14} color="#10b981" />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#10b981' }}>Trim</Text>
                    </TouchableOpacity>
                ) : null}
                {isSending && uploadProgress === null ? null : (
                <TouchableOpacity
                    accessibilityLabel={uploadProgress !== null ? 'Cancel upload' : `Remove ${pending.fileName}`}
                    accessibilityRole="button"
                    onPress={uploadProgress !== null ? onCancelUpload : onRemove}
                    style={{ padding: 6 }}
                >
                    <Icon name="x" size={18} color="#94a3b8" />
                </TouchableOpacity>
                )}
            </View>
        </>
    );
}
