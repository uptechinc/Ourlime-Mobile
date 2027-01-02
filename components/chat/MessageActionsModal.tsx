import { useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Modal from '@/components/ui/AppModal';
import type { LucideIcon } from 'lucide-react-native';
import Icon from 'react-native-vector-icons/Feather';
import ReactionEmojiGrid from '@/components/chat/ReactionEmojiGrid';
import AnimatedActionButton from '@/components/ui/AnimatedActionButton';
import { ModalBackdrop, ModalMotionSurface } from '@/components/ui/ModalMotion';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { afterModalClose } from '@/lib/utils/afterModalClose';

const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '😡', '🔥'];

/** One line of the menu; `icon` is a Feather icon name, or a Lucide icon Feather does not have. */
export type ChatMessageAction = { icon: string | LucideIcon; label: string; onPress: () => void };

type MessageActionsModalProps = {
    visible: boolean;
    actions: ChatMessageAction[];
    /** Leave out when this person can't react here. */
    onReact?: (emoji: string) => void;
    /** Leave out where there is no Delete. */
    onDelete?: () => void;
    onClose: () => void;
};

/** What a long press on a message opens: reactions, then its actions, then Delete. Each tap closes it. */
export default function MessageActionsModal({ visible, actions, onReact, onDelete, onClose }: MessageActionsModalProps) {
    const { colors, isDark } = useAppTheme();
    const { height } = useWindowDimensions();
    const [isChoosingEmoji, setIsChoosingEmoji] = useState(false);
    const close = (): void => {
        setIsChoosingEmoji(false);
        onClose();
    };
    const run = (action: () => void): void => {
        close();
        action();
    };
    // Most of these open another window.
    const runAfterClose = (action: () => void): void => {
        close();
        afterModalClose(action);
    };

    return (
        <Modal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent presentationStyle="overFullScreen" onRequestClose={() => (isChoosingEmoji ? setIsChoosingEmoji(false) : close())}>
            <ModalBackdrop style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' }} onPress={close}>
                <ModalMotionSurface variant="dialog" style={{ minWidth: 240 }}>
                <Pressable onPress={(event) => event.stopPropagation()} style={{ backgroundColor: colors.elevated, borderRadius: 20, padding: 8, shadowColor: '#000', shadowOpacity: isDark ? 0.45 : 0.2, shadowRadius: 16, elevation: 10 }}>
                    {isChoosingEmoji && onReact ? <ReactionEmojiGrid onSelect={(emoji) => run(() => onReact(emoji))} onBack={() => setIsChoosingEmoji(false)} /> : (
                    // A long menu scrolls instead of running off a small phone.
                    <ScrollView style={{ flexGrow: 0, maxHeight: height * 0.8 }}>
                    {onReact && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                            {REACTION_EMOJIS.map((emoji) => (
                                <AnimatedActionButton key={emoji} onPress={() => run(() => onReact(emoji))} feedback="like" accessibilityLabel={`React with ${emoji}`} style={{ padding: 6 }}>
                                    <Text style={{ fontSize: 22 }}>{emoji}</Text>
                                </AnimatedActionButton>
                            ))}
                            <Pressable accessibilityRole="button" accessibilityLabel="More emojis" onPress={() => setIsChoosingEmoji(true)} hitSlop={6} style={{ width: 32, height: 32, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: colors.control }}>
                                <Icon name="plus" size={18} color={colors.icon} />
                            </Pressable>
                        </View>
                    )}

                    {actions.map(({ icon: ActionIcon, label, onPress }) => (
                        <AnimatedActionButton key={label} onPress={() => runAfterClose(onPress)} accessibilityLabel={label} pressScale={0.97} playful={false} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16 }}>
                            {typeof ActionIcon === 'string' ? <Icon name={ActionIcon} size={17} color={colors.icon} /> : <ActionIcon size={17} color={colors.icon} />}
                            <Text style={{ marginLeft: 14, fontSize: 15, color: colors.text, fontWeight: '500' }}>{label}</Text>
                        </AnimatedActionButton>
                    ))}

                    {onDelete ? <AnimatedActionButton
                        onPress={() => runAfterClose(onDelete)}
                        accessibilityLabel="Delete"
                        pressScale={0.97}
                        playful={false}
                        feedback="warning"
                        style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 16 }}
                    >
                        <Icon name="trash-2" size={17} color="#ef4444" />
                        <Text style={{ marginLeft: 14, fontSize: 15, color: '#ef4444', fontWeight: '500' }}>Delete</Text>
                    </AnimatedActionButton> : null}
                    </ScrollView>
                    )}
                </Pressable>
                </ModalMotionSurface>
            </ModalBackdrop>
        </Modal>
    );
}
