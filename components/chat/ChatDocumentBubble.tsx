import { Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { toast } from 'sonner-native';
import { formatFileSize } from '@/components/chat/DocumentPreviewModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { Attachment } from '@/lib/messaging/MessagingService';
import { chatFileShareService } from '@/lib/services/ChatFileShareService';

type ChatDocumentBubbleProps = { attachment: Attachment; isOwn: boolean; spacingBelow: number; onPreview: () => void; onLongPress?: () => void };

/** A document in a message bubble, with Preview and Save. */
export default function ChatDocumentBubble({ attachment, isOwn, spacingBelow, onPreview, onLongPress }: ChatDocumentBubbleProps) {
    const { colors } = useAppTheme();
    return (
        <View style={{
            width: 220,
            borderRadius: 12,
            backgroundColor: isOwn ? 'rgba(0,0,0,0.1)' : colors.control,
            padding: 10,
            borderWidth: 1,
            borderColor: isOwn ? 'rgba(255,255,255,0.2)' : colors.border,
            marginBottom: spacingBelow,
        }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: isOwn ? 'rgba(255,255,255,0.2)' : colors.successSurface, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name="file-text" size={18} color={isOwn ? '#ffffff' : '#10b981'} />
                </View>
                <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: isOwn ? '#ffffff' : colors.text }} numberOfLines={1}>
                        {attachment.fileName}
                    </Text>
                    <Text style={{ fontSize: 11, color: isOwn ? 'rgba(255,255,255,0.9)' : colors.mutedText }}>
                        {formatFileSize(attachment.fileSize)}
                    </Text>
                </View>
            </View>

            {/* Action buttons: Preview + Download */}
            <View style={{ flexDirection: 'row', gap: 6, borderTopWidth: 1, borderTopColor: isOwn ? 'rgba(255,255,255,0.15)' : colors.border, paddingTop: 8 }}>
                <TouchableOpacity
                    onPress={onPreview}
                    onLongPress={onLongPress}
                    style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: isOwn ? 'rgba(255,255,255,0.2)' : colors.surface,
                        borderRadius: 8,
                        paddingVertical: 6,
                        gap: 4,
                    }}
                >
                    <Icon name="eye" size={13} color={isOwn ? '#ffffff' : '#10b981'} />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: isOwn ? '#ffffff' : colors.accentText }}>Preview</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    onPress={() => {
                        void chatFileShareService.share(attachment.url, attachment.fileName, attachment.fileType).catch((error: unknown) => {
                            console.error('[ChatDocumentBubble.saveFile] Error:', error);
                            toast.error('The file could not be saved.');
                        });
                    }}
                    onLongPress={onLongPress}
                    style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: isOwn ? 'rgba(255,255,255,0.2)' : colors.surface,
                        borderRadius: 8,
                        paddingVertical: 6,
                        gap: 4,
                    }}
                >
                    <Icon name="download" size={13} color={isOwn ? '#ffffff' : colors.icon} />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: isOwn ? '#ffffff' : colors.secondaryText }}>Save</Text>
                </TouchableOpacity>
            </View>
        </View>
    );
}
