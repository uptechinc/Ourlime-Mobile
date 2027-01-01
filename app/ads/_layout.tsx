import { Stack } from 'expo-router';
import PageAccessBoundary from '@/components/pageAccess/PageAccessBoundary';
import { renderReadableScreen } from '@/components/navigation/ResponsiveScreen';

export default function AdsLayout() {
  return <PageAccessBoundary><Stack screenLayout={renderReadableScreen} screenOptions={{ headerShown: false, animation: 'slide_from_right', gestureEnabled: true }} /></PageAccessBoundary>;
}
