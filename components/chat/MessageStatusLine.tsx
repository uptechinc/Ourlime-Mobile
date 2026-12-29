import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MessagePendingIcon from '@/components/chat/MessagePendingIcon';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { FullMessage } from '@/lib/messaging/MessagingService';

type MessageStatusLineProps = {
    time: string;
    isOwn: boolean;
    /** Drawn on the green of your own bubble; false on the chat background or someone else's bubble. */
    isOnGreen: boolean;
    isRead: boolean;
    isStarred: boolean;
    isEdited: boolean;
    localState: FullMessage['localState'];
    style?: StyleProp<ViewStyle>;
};

/** The end of a message: star, "Edited", its time, and on your own message the clock or ticks. */
export default function MessageStatusLine({ time, isOwn, isOnGreen, isRead, isStarred, isEdited, localState, style }: MessageStatusLineProps) {
    const { colors, isDark } = useAppTheme();
    const quiet = isOnGreen ? 'rgba(255,255,255,0.9)' : colors.mutedText;
    const readTick = isOnGreen || isDark ? '#7dd3fc' : '#0369a1';
    return (
        <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }, style]}>
            {isStarred ? <Ionicons name="star" size={11} color={quiet} accessibilityLabel="Starred" /> : null}
            <Text style={{ fontSize: 11, color: quiet }}>{isEdited ? 'Edited · ' : ''}{time}</Text>
            {!isOwn ? null : localState === 'pending' ? (
                <MessagePendingIcon color={quiet} />
            ) : localState === 'failed' ? (
                <Ionicons name="alert-circle" size={15} color={isOnGreen ? '#fca5a5' : colors.destructiveText} accessibilityLabel="Not sent" />
            ) : (
                <Ionicons name={isRead ? 'checkmark-done' : 'checkmark'} size={15} color={isRead ? readTick : quiet} accessibilityLabel={isRead ? 'Read' : 'Sent'} />
            )}
        </View>
    );
}
