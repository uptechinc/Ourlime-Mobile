import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import AnimatedActionButton from '@/components/ui/AnimatedActionButton';
import { ModalBackdrop, ModalMotionSurface } from '@/components/ui/ModalMotion';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { afterModalClose } from '@/lib/utils/afterModalClose';

/** One choice in the attach sheet; `icon` is a Feather icon name. */
export type ChatAttachOption = {
    key: string;
    icon: string;
    label: string;
    description: string;
    accessibilityLabel?: string;
    color: string;
    background: string;
    onPress: () => void;
};

type ChatAttachSheetProps = { visible: boolean; options: ChatAttachOption[]; onClose: () => void };

export default function ChatAttachSheet({ visible, options, onClose }: ChatAttachSheetProps) {
    const { colors } = useAppTheme();
    const insets = useSafeAreaInsets();
    const { height } = useWindowDimensions();
    return (
        <Modal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent presentationStyle="overFullScreen" onRequestClose={onClose}>
            <ModalBackdrop style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }} onPress={onClose}>
                <ModalMotionSurface variant="sheet">
                <Pressable onPress={(event) => event.stopPropagation()} style={{ backgroundColor: colors.elevated, borderTopLeftRadius: 24, borderTopRightRadius: 24 }}>
                    <ScrollView style={{ flexGrow: 0, maxHeight: height * 0.8 }} contentContainerStyle={{ gap: 12, padding: 20, paddingBottom: insets.bottom + 16 }}>
                        <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '800', color: colors.text, marginBottom: 4 }}>Attach</Text>

                        {options.map((option) => (
                            <AnimatedActionButton
                                key={option.key}
                                onPress={() => { onClose(); afterModalClose(option.onPress); }}
                                feedback="share"
                                accessibilityLabel={option.accessibilityLabel ?? option.label}
                                pressScale={0.97}
                                playful={false}
                                style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.control, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}
                            >
                                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: option.background, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
                                    <Icon name={option.icon} size={20} color={option.color} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{option.label}</Text>
                                    <Text style={{ fontSize: 12, color: colors.mutedText }}>{option.description}</Text>
                                </View>
                            </AnimatedActionButton>
                        ))}
                    </ScrollView>
                </Pressable>
                </ModalMotionSurface>
            </ModalBackdrop>
        </Modal>
    );
}
