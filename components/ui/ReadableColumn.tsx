import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ContentWidthContext } from '@/lib/hooks/useContentWidth';
import { getColumnWidth, READABLE_COLUMN_WIDTH } from '@/lib/helpers/responsiveLayout';

/** Room the two side lines take, so a grid sized from the width still fits its last tile. */
const SIDE_BORDERS = 2;

type ReadableColumnProps = {
  children: ReactNode;
  maxWidth?: number;
  /** Colour beside the column (default: the app canvas). Pass "transparent" over a surface with its own colour. */
  backgroundColor?: string;
};

/**
 * Keeps a screen or full-screen modal at a comfortable width on iPads and phones held sideways; on a phone held upright
 * it fills the window as before. The same two views are always rendered, so rotating never remounts the screen.
 */
export default function ReadableColumn({ children, maxWidth = READABLE_COLUMN_WIDTH, backgroundColor }: ReadableColumnProps) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // On a phone held sideways the SafeAreaViews inside keep clear of the notch, so that room is added to the column.
  const sideInsets = insets.left + insets.right;
  const columnWidth = getColumnWidth(width, maxWidth + sideInsets);
  const hasSides = columnWidth < width;
  return (
    <View style={[styles.area, { backgroundColor: backgroundColor ?? colors.canvas }]}>
      <View style={[styles.column, { maxWidth: columnWidth, borderColor: colors.border, borderLeftWidth: hasSides ? StyleSheet.hairlineWidth : 0, borderRightWidth: hasSides ? StyleSheet.hairlineWidth : 0 }, hasSides ? styles.clipped : null]}>
        <ContentWidthContext.Provider value={columnWidth - sideInsets - (hasSides ? SIDE_BORDERS : 0)}>{children}</ContentWidthContext.Provider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1 },
  column: { flex: 1, width: '100%', alignSelf: 'center' },
  clipped: { overflow: 'hidden' },
});
