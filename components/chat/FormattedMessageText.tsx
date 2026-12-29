import { Fragment, useMemo, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { parseTextFormat, type TextSpan } from '@/lib/chat/textFormat';

type FormattedMessageTextProps = {
    text: string;
    color: string;
    linkColor: string;
    /** Draws the text between links, e.g. with @names in bold. */
    renderPart?: (text: string) => ReactNode;
    onOpenLink: (url: string) => void;
    onLongPress?: () => void;
};

const MONOSPACE = Platform.select({ ios: 'Menlo', default: 'monospace' });

function markStyle({ marks }: TextSpan): TextStyle {
    return {
        ...(marks.includes('bold') ? { fontWeight: '700' } : {}),
        ...(marks.includes('italic') ? { fontStyle: 'italic' } : {}),
        ...(marks.includes('strike') ? { textDecorationLine: 'line-through' } : {}),
        ...(marks.includes('code') ? { fontFamily: MONOSPACE, fontSize: 14 } : {}),
    };
}

/** Message text with its links and formatting (lib/chat/textFormat.ts), for community and 1:1 chats. */
export default function FormattedMessageText({ text, color, linkColor, renderPart, onOpenLink, onLongPress }: FormattedMessageTextProps) {
    const blocks = useMemo(() => parseTextFormat(text), [text]);
    const textStyle: TextStyle = { fontSize: 15, lineHeight: 21, color };

    const renderSpans = (spans: readonly TextSpan[]): ReactNode => spans.map((span, index) => {
        const { url } = span;
        if (url) {
            return (
                <Text key={index} accessibilityRole="link" onPress={() => onOpenLink(url)} onLongPress={onLongPress} style={[markStyle(span), { color: linkColor, textDecorationLine: span.marks.includes('strike') ? 'underline line-through' : 'underline' }]}>
                    {span.text}
                </Text>
            );
        }
        const content = renderPart && !span.marks.includes('code') ? renderPart(span.text) : span.text;
        return span.marks.length === 0 ? <Fragment key={index}>{content}</Fragment> : <Text key={index} style={markStyle(span)}>{content}</Text>;
    });

    const [first] = blocks;
    // Ordinary words stay one Text, so the time still fits beside the last line.
    if (blocks.length === 1 && first.kind === 'text') return <Text style={[styles.grow, textStyle]}>{renderSpans(first.spans)}</Text>;
    return (
        <View style={[styles.grow, styles.blocks]}>
            {blocks.map((block, index) => {
                if (block.kind === 'code') return <View key={index} style={styles.code}><Text style={[textStyle, { fontFamily: MONOSPACE, fontSize: 14 }]}>{block.text}</Text></View>;
                if (block.kind === 'quote') return <View key={index} style={[styles.quote, { borderLeftColor: linkColor }]}><Text style={textStyle}>{renderSpans(block.spans)}</Text></View>;
                if (block.kind === 'text') return <Text key={index} style={textStyle}>{renderSpans(block.spans)}</Text>;
                const items = block.kind === 'bullets'
                    ? block.items.map((spans) => ({ mark: '•', spans }))
                    : block.items.map(({ number, spans }) => ({ mark: `${number}.`, spans }));
                return (
                    <View key={index}>
                        {items.map(({ mark, spans }, itemIndex) => (
                            <View key={itemIndex} style={styles.item}>
                                <Text style={[textStyle, styles.mark]}>{mark}</Text>
                                <Text style={[textStyle, styles.itemText]}>{renderSpans(spans)}</Text>
                            </View>
                        ))}
                    </View>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    grow: { flexGrow: 1, flexShrink: 1 },
    blocks: { gap: 4 },
    code: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: 'rgba(127,127,127,0.22)' },
    quote: { borderLeftWidth: 3, paddingLeft: 8 },
    item: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    mark: { minWidth: 14 },
    itemText: { flexShrink: 1 },
});
