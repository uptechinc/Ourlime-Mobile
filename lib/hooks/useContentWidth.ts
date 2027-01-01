import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Set by ReadableColumn; null outside a column. */
export const ContentWidthContext = createContext<number | null>(null);

/** The width a screen really has: its column on tablets, the window otherwise. Follows rotation and Split View. */
export function useContentWidth(): number {
  const columnWidth = useContext(ContentWidthContext);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return columnWidth ?? width - insets.left - insets.right;
}
