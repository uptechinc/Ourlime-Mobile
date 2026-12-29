import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Pin } from 'lucide-react-native';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import { describeMessageForReply } from '@/lib/messaging/replyPreview';

type DirectPinnedBarProps = { messages: readonly FullMessage[]; onOpen: (message: FullMessage) => void };

/** Under the header: a tap goes to the pinned message, and the next tap to the one pinned before it. */
export default function DirectPinnedBar({ messages, onOpen }: DirectPinnedBarProps) {
    const { colors } = useAppTheme();
    const [index, setIndex] = useState(0);
    if (messages.length === 0) return null;
    const position = index % messages.length;
    const message = messages[position];
    const text = describeMessageForReply(message);
    const count = messages.length > 1 ? `${position + 1} of ${messages.length}` : '';

    const handlePress = (): void => {
        onOpen(message);
        setIndex(position + 1);
    };

    return (
        <Pressable accessibilityRole="button" accessibilityLabel={`Pinned message${count ? ` ${count}` : ''}: ${text}`} onPress={handlePress} android_ripple={PROJECT_RIPPLE} style={[styles.bar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
            <Pin size={18} color={colors.accentText} />
            <View style={styles.copy}><Text numberOfLines={1} style={{ color: colors.text, fontSize: 14 }}>{text}</Text></View>
            {count ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>{count}</Text> : null}
        </Pressable>
    );
}

const styles = StyleSheet.create({
    bar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
    copy: { flex: 1, minWidth: 0 },
});
