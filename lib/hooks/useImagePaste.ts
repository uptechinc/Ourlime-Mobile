import { useEffect, useRef, type RefObject } from 'react';
import { NativeEventEmitter, NativeModules, Platform, findNodeHandle, type TextInput } from 'react-native';

/** An image the person pasted or picked from their keyboard, copied into the app cache. */
export type PastedImage = {
    uri: string;
    mimeType: string;
    fileName: string;
    sizeBytes: number;
};

type PasteEvent = PastedImage & { reactTag: number };

type ImagePasteModule = {
    enable: (reactTag: number) => Promise<boolean>;
    addListener: (eventName: string) => void;
    removeListeners: (count: number) => void;
};

const PASTE_EVENT = 'OurlimeImagePaste';
// The box may not be on screen yet on the first try (Fabric mounts it a frame later).
const ENABLE_RETRY_DELAYS_MS = [0, 150, 500, 1500];

const readModule = (): ImagePasteModule | null => {
    if (Platform.OS !== 'android') return null;
    return (NativeModules as { OurlimeImagePaste?: ImagePasteModule }).OurlimeImagePaste ?? null;
};

/** Whether this app build can take pasted images (Android builds from 1.3.4 on). */
export const isImagePasteSupported = (): boolean => readModule() !== null;

/**
 * Lets the message box `inputRef` take images from the keyboard (Gboard's clipboard, GIFs, stickers) and pasted
 * images. Each one is passed to `onImage`. On builds without the native part (iOS, Android before 1.3.4) it does
 * nothing, and the keyboard keeps saying image pasting isn't supported.
 */
export function useImagePaste(inputRef: RefObject<TextInput | null>, onImage: (image: PastedImage) => void): void {
    const onImageRef = useRef(onImage);
    onImageRef.current = onImage;

    useEffect(() => {
        const nativeModule = readModule();
        if (!nativeModule) return undefined;
        let cancelled = false;
        let reactTag: number | null = null;
        const timers: ReturnType<typeof setTimeout>[] = [];

        const tryEnable = (attempt: number) => {
            if (cancelled) return;
            const tag = inputRef.current ? findNodeHandle(inputRef.current) : null;
            const retry = () => {
                const delay = ENABLE_RETRY_DELAYS_MS[attempt + 1];
                if (delay !== undefined) timers.push(setTimeout(() => tryEnable(attempt + 1), delay));
            };
            if (typeof tag !== 'number') { retry(); return; }
            nativeModule.enable(tag)
                .then((enabled) => {
                    if (enabled) reactTag = tag;
                    else retry();
                })
                .catch((error: unknown) => {
                    console.warn('[useImagePaste] Error:', error instanceof Error ? error.message : String(error));
                });
        };
        tryEnable(0);

        const emitter = new NativeEventEmitter(nativeModule);
        const subscription = emitter.addListener(PASTE_EVENT, (event: PasteEvent) => {
            if (reactTag === null || event.reactTag !== reactTag) return;
            onImageRef.current({ uri: event.uri, mimeType: event.mimeType, fileName: event.fileName, sizeBytes: event.sizeBytes });
        });

        return () => {
            cancelled = true;
            timers.forEach(clearTimeout);
            subscription.remove();
        };
    }, [inputRef]);
}
