import { Dimensions, Platform, useWindowDimensions } from 'react-native';

/**
 * Height of the area a bottom sheet sits at the bottom of. Android modals here draw under the system bars, so they need
 * the screen. On iOS the modal is the window, which in Split View or Stage Manager is shorter than the screen: using
 * the screen pushed the sheet below the visible area.
 */
export function useSheetHostHeight(): number {
  const { height } = useWindowDimensions();
  return Platform.OS === 'android' ? Dimensions.get('screen').height : height;
}
