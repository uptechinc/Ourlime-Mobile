import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import SheetNote from '@/components/chat/group/info/SheetNote';
import SheetSearch from '@/components/chat/group/info/SheetSearch';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useDirectSearch } from '@/lib/hooks/useDirectSearch';
import { formatMessageTime, getMsgId } from '@/lib/messaging/chatMessageHelpers';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import { describeMessageForReply } from '@/lib/messaging/replyPreview';

type DirectSearchSheetProps = { peerId: string; peerName: string; viewerId: string; onOpen: (message: FullMessage) => void; onClose: () => void };

/** Finding a message in a 1:1 chat by its words, file name, place or contact. */
export default function DirectSearchSheet({ peerId, peerName, viewerId, onOpen, onClose }: DirectSearchSheetProps) {
    const { colors } = useAppTheme();
    const [text, setText] = useState('');
    const { results, status, hasOlder, searchOlder, retry } = useDirectSearch(peerId, viewerId, text);

    const footer = status === 'loading' || status === 'more' ? <ActivityIndicator accessibilityLabel="Searching" color={colors.accent} style={styles.loading} /> : status === 'error' || hasOlder ? (
        <Pressable accessibilityRole="button" onPress={status === 'error' ? retry : searchOlder} android_ripple={PROJECT_RIPPLE} style={styles.more}>
            <Text style={{ color: colors.accentText, fontSize: 15, fontWeight: '700' }}>{status === 'error' ? 'Could not search. Try again' : 'Search older messages'}</Text>
        </Pressable>
    ) : null;

    return (
        <PickerSheet visible isTall title="Search this chat" onClose={onClose}>
            <SheetSearch value={text} onChange={setText} placeholder="Search messages" />
            <View style={styles.fill}>
                <FlashList
                    data={results}
                    keyExtractor={getMsgId}
                    keyboardShouldPersistTaps="handled"
                    renderItem={({ item }) => {
                        const name = item.senderId === viewerId ? 'You' : peerName;
                        const moment = formatMessageTime(item.timestamp);
                        const preview = describeMessageForReply(item);
                        return (
                            <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${moment}: ${preview}`} onPress={() => { onClose(); onOpen(item); }} android_ripple={PROJECT_RIPPLE} style={styles.row}>
                                <View style={styles.line}>
                                    <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>{name}</Text>
                                    <Text style={{ color: colors.mutedText, fontSize: 12 }}>{moment}</Text>
                                </View>
                                <Text numberOfLines={2} style={{ color: colors.secondaryText, fontSize: 14, lineHeight: 20 }}>{preview}</Text>
                            </Pressable>
                        );
                    }}
                    ListEmptyComponent={!text.trim() ? <SheetNote text="Type a word to find it in this chat." /> : status === 'ready' ? <SheetNote text={hasOlder ? 'Nothing found in the latest messages.' : 'Nothing found.'} /> : null}
                    ListFooterComponent={footer}
                />
            </View>
        </PickerSheet>
    );
}

const styles = StyleSheet.create({
    fill: { flex: 1 },
    loading: { paddingVertical: 24 },
    more: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
    row: { minHeight: 60, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10 },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    name: { flex: 1, fontSize: 14, fontWeight: '700' },
});
