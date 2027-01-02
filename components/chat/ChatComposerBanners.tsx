import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ChatContextBannerProps = {
    icon: 'edit-2' | 'corner-up-left';
    title: string;
    detail: string;
    cancelLabel: string;
    onCancel: () => void;
};

/** Above the message box: the message being answered or edited. */
export function ChatContextBanner({ icon, title, detail, cancelLabel, onCancel }: ChatContextBannerProps) {
    const { colors } = useAppTheme();
    const isEdit = icon === 'edit-2';
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.successSurface, borderTopWidth: 2, borderTopColor: '#10b981', paddingHorizontal: 14, paddingVertical: 9 }}>
            <Icon name={icon} size={14} color={colors.accentText} />
            <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.accentText }}>{title}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: isEdit ? colors.mutedText : colors.secondaryText }}>{detail}</Text>
            </View>
            <TouchableOpacity accessibilityLabel={cancelLabel} accessibilityRole="button" hitSlop={10} onPress={onCancel} style={isEdit ? { padding: 4 } : undefined}>
                <Icon name="x" size={18} color={colors.mutedText} />
            </TouchableOpacity>
        </View>
    );
}

/** Above the message box: a file being prepared or a voice note being sent. */
export function ChatProgressBanner({ text }: { text: string }) {
    const { colors } = useAppTheme();
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.successSurface, paddingHorizontal: 14, paddingVertical: 9 }}>
            <ActivityIndicator size="small" color={colors.accentText} />
            <Text style={{ flex: 1, fontSize: 12, fontWeight: '700', color: colors.accentText }}>{text}</Text>
        </View>
    );
}

/** What this person can do about it, e.g. unblock. */
export type ChatDisabledAction = { label: string; busyLabel: string; isBusy: boolean; onPress: () => void };

type ChatDisabledBannerProps = { reason: string; tone: 'danger' | 'neutral'; bottomInset: number; action?: ChatDisabledAction };

/** In place of the message box when this person can't write here. */
export function ChatDisabledBanner({ reason, tone, bottomInset, action }: ChatDisabledBannerProps) {
    const { colors } = useAppTheme();
    const isDanger = tone === 'danger';
    return (
        <View style={{
            backgroundColor: isDanger ? colors.destructiveSurface : colors.surface,
            paddingTop: 14,
            paddingBottom: isDanger ? 14 : Math.max(14, bottomInset),
            paddingHorizontal: 16,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            alignItems: 'center',
        }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: isDanger ? colors.destructiveText : colors.secondaryText, textAlign: 'center' }}>{reason}</Text>
            {action ? (
                <TouchableOpacity accessibilityRole="button" accessibilityState={{ busy: action.isBusy }} disabled={action.isBusy} onPress={action.onPress} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.accentText }}>{action.isBusy ? action.busyLabel : action.label}</Text>
                </TouchableOpacity>
            ) : null}
        </View>
    );
}
