import { useCallback, useState } from 'react';

const MAX_REMEMBERED_SHAPES = 500;
/** Shapes of pictures already loaded, so a card that scrolls back in has its right height from the start. */
const rememberedShapes = new Map<string, number>();

type ImageAspect = { aspect: number | undefined; handleAspect: (aspect: number) => void };

/** A picture's width divided by its height: undefined until it has loaded once. Pass handleAspect to CachedImage. */
export function useImageAspect(uri: string | undefined): ImageAspect {
  const [loaded, setLoaded] = useState<{ uri: string; aspect: number } | null>(null);
  const handleAspect = useCallback((aspect: number) => {
    if (!uri) return;
    if (!rememberedShapes.has(uri) && rememberedShapes.size >= MAX_REMEMBERED_SHAPES) {
      const oldest = rememberedShapes.keys().next().value;
      if (oldest !== undefined) rememberedShapes.delete(oldest);
    }
    rememberedShapes.set(uri, aspect);
    setLoaded((current) => (current?.uri === uri && current.aspect === aspect ? current : { uri, aspect }));
  }, [uri]);
  const aspect = loaded && loaded.uri === uri ? loaded.aspect : uri ? rememberedShapes.get(uri) : undefined;
  return { aspect, handleAspect };
}
