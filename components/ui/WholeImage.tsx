import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import CachedImage from '@/components/ui/CachedImage';
import { getWholeImageHeight } from '@/lib/helpers/responsiveLayout';
import { useImageAspect } from '@/lib/hooks/useImageAspect';

type WholeImageProps = {
  uri: string;
  /** Shape to hold while the picture loads (width divided by height). */
  fallbackAspect?: number;
  backgroundColor?: string;
  accessibilityLabel?: string;
};

/** A full-width picture shown whole in its own shape: a very tall one is fitted inside a limit, never cropped. */
export default function WholeImage({ uri, fallbackAspect = 1200 / 630, backgroundColor, accessibilityLabel }: WholeImageProps) {
  const { height: windowHeight } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const { aspect, handleAspect } = useImageAspect(uri);
  const shape = aspect ?? fallbackAspect;

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[{ width: '100%', backgroundColor }, width > 0 ? { height: getWholeImageHeight(width, windowHeight, shape) } : { aspectRatio: shape }]}
    >
      <CachedImage uri={uri} contentFit="contain" accessibilityLabel={accessibilityLabel} style={{ width: '100%', height: '100%' }} onAspect={handleAspect} />
    </View>
  );
}
