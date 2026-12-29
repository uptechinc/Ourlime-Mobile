import type { ReactNode } from 'react';
import { toast } from 'sonner-native';
import FormattedMessageText from '@/components/chat/FormattedMessageText';
import { useDeepLinkNavigation } from '@/lib/hooks/useDeepLinkNavigation';

type MessageTextProps = {
    text: string;
    color: string;
    linkColor: string;
    /** Draws the text between links, e.g. with @names in bold. */
    renderPart?: (text: string) => ReactNode;
    /** Holding a link opens the message menu, like the rest of the message. */
    onLongPress?: () => void;
};

/** The words of a message, with their formatting. Links are underlined and open with a tap. */
export default function MessageText({ text, color, linkColor, renderPart, onLongPress }: MessageTextProps) {
    const { openLink } = useDeepLinkNavigation();
    const open = (url: string): void => {
        openLink(url).catch((error: unknown) => {
            console.error('[MessageText.open] Error:', error);
            toast.error('This link could not be opened.');
        });
    };
    return <FormattedMessageText text={text} color={color} linkColor={linkColor} renderPart={renderPart} onOpenLink={open} onLongPress={onLongPress} />;
}
