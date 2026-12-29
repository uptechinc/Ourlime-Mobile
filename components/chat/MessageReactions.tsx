import { Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { FullMessage } from '@/lib/messaging/MessagingService';

type MessageReactionsProps = {
    reactions: FullMessage['reactions'];
    currentUserId: string;
    /** Leave out when this person can't react here; the reactions still show. */
    onReact?: (emoji: string) => void;
    /** Who reacted; opens by holding a reaction, or with a tap when this person can't react. */
    onShowPeople?: () => void;
};

/** The reactions under a message; tapping one adds or takes back your own. */
export default function MessageReactions({ reactions, currentUserId, onReact, onShowPeople }: MessageReactionsProps) {
    const { colors } = useAppTheme();
    const summary = Object.entries(reactions ?? {}).map(([emoji, users]) => ({ emoji, count: users.length, isMine: users.includes(currentUserId) }));
    if (summary.length === 0) return null;

    return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4, gap: 4 }}>
            {summary.map(({ emoji, count, isMine }) => (
                <TouchableOpacity
                    key={emoji}
                    accessibilityRole="button"
                    accessibilityLabel={`${emoji}, ${count} ${count === 1 ? 'person' : 'people'}`}
                    accessibilityState={{ selected: isMine }}
                    hitSlop={{ top: 6, bottom: 10, left: 2, right: 2 }}
                    accessibilityHint={onShowPeople && onReact ? 'Hold to see who reacted' : undefined}
                    onPress={onReact ? () => onReact(emoji) : onShowPeople}
                    onLongPress={onShowPeople}
                    disabled={!onReact && !onShowPeople}
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor: isMine ? colors.successSurface : colors.control,
                        borderRadius: 12,
                        paddingHorizontal: 8,
                        minHeight: 28,
                        borderWidth: 1,
                        borderColor: isMine ? colors.accent : colors.border,
                    }}
                >
                    <Text style={{ fontSize: 13 }}>{emoji}</Text>
                    <Text style={{ fontSize: 12, color: colors.secondaryText, marginLeft: 4 }}>{count}</Text>
                </TouchableOpacity>
            ))}
        </View>
    );
}
