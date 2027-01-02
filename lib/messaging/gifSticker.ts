import type { GifAsset } from '@/lib/services/GifService';
import type { Sticker } from '@/lib/types/sticker';

/** A GIF is stored as a sticker of the pack "giphy", with the same size as on the website. */
export const gifAsSticker = (gif: GifAsset): Sticker => ({
    id: gif.id, name: gif.name, imageUrl: gif.imageUrl, packId: 'giphy', width: 240, height: 180,
    keywords: [], category: '', order: 0, enabled: true, isAnimated: true,
});
