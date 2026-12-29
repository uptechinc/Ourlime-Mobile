import { Fragment, type ReactNode } from 'react';
import { Text } from 'react-native';
import { toast } from 'sonner-native';
import { useDeepLinkNavigation } from '@/lib/hooks/useDeepLinkNavigation';
import { splitLinks } from '@/lib/messaging/messageLinks';

type MessageTextProps = {
    text: string;
    color: string;
    linkColor: string;
    /** Draws the text between links, e.g. with @names in bold. */
    renderPart?: (text: string) => ReactNode;
    /** Holding a link opens the message menu, like the rest of the message. */
    onLongPress?: () => void;
};

/** The words of a message. Links are underlined and open with a tap. */
export default function MessageText({ text, color, linkColor, renderPart, onLongPress }: MessageTextProps) {
    const { openLink } = useDeepLinkNavigation();
    const open = (url: string): void => {
        openLink(url).catch((error: unknown) => {
            console.error('[MessageText.open] Error:', error);
            toast.error('This link could not be opened.');
        });
    };
    return (
        <Text style={{ flexGrow: 1, flexShrink: 1, fontSize: 15, color, lineHeight: 21 }}>
            {splitLinks(text).map((part, index) => (part.isLink ? (
                <Text key={index} accessibilityRole="link" onPress={() => open(part.text)} onLongPress={onLongPress} style={{ color: linkColor, textDecorationLine: 'underline' }}>{part.text}</Text>
            ) : <Fragment key={index}>{renderPart ? renderPart(part.text) : part.text}</Fragment>))}
        </Text>
    );
}
