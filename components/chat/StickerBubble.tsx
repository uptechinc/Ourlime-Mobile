import { useState } from 'react';
import { Text } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { getLocalStickerSource } from '@/assets/images/stickers/stickerMap';

type StickerBubbleProps = { url: string; width: number; height: number };

export default function StickerBubble({ url, width, height }: StickerBubbleProps) {
    const [errored, setErrored] = useState(false);
    const localSource = getLocalStickerSource(url);
    const imageSource = localSource ?? { uri: url };
    const stickerSize = { width: Math.min(width, 160), height: Math.min(height, 160) };

    return (
        errored ? (
            <Text style={{ fontSize: 52 }}>🎨</Text>
        ) : (
            <ExpoImage
                source={imageSource}
                style={stickerSize}
                contentFit="contain"
                cachePolicy="memory-disk"
                onError={() => setErrored(true)}
            />
        )
    );
}
