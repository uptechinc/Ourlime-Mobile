import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { EMOJI_CATEGORIES } from '@/components/chat/EmojiStickerKeyboard';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ReactionEmojiGridProps = { onSelect: (emoji: string) => void; onBack: () => void };

/** Every emoji of the emoji keyboard, one kind at a time, to react with. */
export default function ReactionEmojiGrid({ onSelect, onBack }: ReactionEmojiGridProps) {
    const { colors } = useAppTheme();
    const [categoryId, setCategoryId] = useState(EMOJI_CATEGORIES[0].id);
    const category = EMOJI_CATEGORIES.find(({ id }) => id === categoryId) ?? EMOJI_CATEGORIES[0];
    return (
        <View style={styles.grid}>
            <View style={styles.header}>
                <Pressable accessibilityRole="button" accessibilityLabel="Back to the message menu" onPress={onBack} style={styles.back}>
                    <Icon name="arrow-left" size={20} color={colors.icon} />
                </Pressable>
                <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>React with an emoji</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
                {EMOJI_CATEGORIES.map(({ id, name, icon }) => (
                    <Pressable key={id} accessibilityRole="tab" accessibilityLabel={name} accessibilityState={{ selected: id === categoryId }} onPress={() => setCategoryId(id)} style={[styles.tab, { borderBottomColor: id === categoryId ? colors.accent : 'transparent' }]}>
                        <Icon name={icon} size={18} color={id === categoryId ? colors.accentText : colors.icon} />
                    </Pressable>
                ))}
            </ScrollView>
            <ScrollView key={categoryId} style={styles.list} contentContainerStyle={styles.emojis}>
                {category.emojis.map((emoji) => (
                    <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`React with ${emoji}`} onPress={() => onSelect(emoji)} style={styles.emoji}>
                        <Text style={{ fontSize: 26 }}>{emoji}</Text>
                    </Pressable>
                ))}
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    grid: { width: 308 },
    header: { flexDirection: 'row', alignItems: 'center' },
    back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    tabs: { flexGrow: 0 },
    tab: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2 },
    list: { height: 300 },
    emojis: { flexDirection: 'row', flexWrap: 'wrap' },
    emoji: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
