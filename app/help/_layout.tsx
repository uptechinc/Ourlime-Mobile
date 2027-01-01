import { Stack } from 'expo-router';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { renderReadableScreen } from '@/components/navigation/ResponsiveScreen';

export default function HelpLayout() {
	const { colors } = useAppTheme();

	return (
		<Stack
			screenLayout={renderReadableScreen}
			screenOptions={{
				headerShown: false,
				animation: 'slide_from_right',
				gestureEnabled: true,
				gestureDirection: 'horizontal',
				contentStyle: { backgroundColor: colors.canvas },
			}}
		/>
	);
}
