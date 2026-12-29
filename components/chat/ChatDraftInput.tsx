import { memo, useEffect, useRef, useState } from 'react';
import { Platform, TextInput } from 'react-native';
import { LinkInputBanner } from '@/components/chat/LinkPreviewMessage';
import { useImagePaste, type PastedImage } from '@/lib/hooks/useImagePaste';
import { useChatDraftValue, type ChatDraft } from '@/lib/messaging/ChatDraft';
import { findFirstUrl } from '@/lib/services/OpenGraphService';

const readDraftText = (text: string): string => text;
const readDraftUrl = (text: string): string | null => findFirstUrl(text);

type ChatDraftInputProps = {
    draft: ChatDraft;
    placeholder: string;
    textColor: string;
    placeholderColor: string;
    onChangeText: (text: string) => void;
    onFocus: () => void;
    onPasteImage: (image: PastedImage) => void;
    /** Where the cursor is, for finishing an @name in the middle of the text. */
    onSelectionChange?: (selection: TextSelection) => void;
    /** Opens the keyboard each time this changes to another value: a message is answered or edited. */
    focusKey?: string | null;
};

/** The message menu closes first; a keyboard opened behind it would close again. */
const FOCUS_DELAY_MS = 250;

export type TextSelection = { start: number; end: number };

/** The message box. It alone redraws on each keystroke; the rest of the chat screen doesn't. */
export const ChatDraftInput = memo(function ChatDraftInput({ draft, placeholder, textColor, placeholderColor, onChangeText, onFocus, onPasteImage, onSelectionChange, focusKey = null }: ChatDraftInputProps) {
    const text = useChatDraftValue(draft, readDraftText);
    const inputRef = useRef<TextInput>(null);
    // Images from the keyboard (Gboard's clipboard, GIFs, stickers) and pasted images become the attachment.
    useImagePaste(inputRef, onPasteImage);
    useEffect(() => {
        if (focusKey === null) return;
        const timer = setTimeout(() => inputRef.current?.focus(), FOCUS_DELAY_MS);
        return () => clearTimeout(timer);
    }, [focusKey]);
    return (
        <TextInput
            ref={inputRef}
            style={{
                flex: 1,
                fontSize: 15,
                color: textColor,
                paddingHorizontal: 6,
                paddingVertical: Platform.OS === 'ios' ? 6 : 4,
                maxHeight: 100,
            }}
            placeholder={placeholder}
            placeholderTextColor={placeholderColor}
            value={text}
            onChangeText={onChangeText}
            multiline
            autoCapitalize="sentences"
            onFocus={onFocus}
            onSelectionChange={onSelectionChange ? (event) => onSelectionChange(event.nativeEvent.selection) : undefined}
        />
    );
});

/** Preview of a link being typed, until it's dismissed; a new link (or an emptied box) shows previews again. */
export const DraftLinkBanner = memo(function DraftLinkBanner({ draft }: { draft: ChatDraft }) {
    const url = useChatDraftValue(draft, readDraftUrl);
    const [dismissedUrl, setDismissedUrl] = useState<string | null>(null);
    if (!url && dismissedUrl) setDismissedUrl(null);
    if (!url || url === dismissedUrl) return null;
    return <LinkInputBanner url={url} onDismiss={() => setDismissedUrl(url)} />;
});
