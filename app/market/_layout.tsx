import { Stack } from 'expo-router';
import PageAccessBoundary from '@/components/pageAccess/PageAccessBoundary';
import { renderWideScreen } from '@/components/navigation/ResponsiveScreen';

export default function MarketplaceLayout() {
  return <PageAccessBoundary><Stack screenLayout={renderWideScreen} screenOptions={{ headerShown: false, animation: 'slide_from_right', gestureEnabled: true }} /></PageAccessBoundary>;
}
