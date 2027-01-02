import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { adminUserService, type AdminUserInterests } from '@/lib/services/AdminUserService';

type UserInterestsProps = { userId: string; refreshSignal: number };

function ChipGroup({ title, values }: { title: string; values: string[] }) {
	const { colors } = useAppTheme();
	return (
		<View style={{ gap: space.xs }}>
			<Text style={[type.label, { color: colors.mutedText }]}>{title}</Text>
			{values.length ? (
				<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
					{values.map((value, index) => (
						<Text key={`${value}-${index}`} style={[type.meta, { paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.successBorder, backgroundColor: colors.successSurface, color: colors.accentText }]}>
							{value}
						</Text>
					))}
				</View>
			) : (
				<Text style={[type.body, { color: colors.mutedText }]}>None added</Text>
			)}
		</View>
	);
}

/** The member's interests and skills, loaded when their record opens. */
export default function UserInterests({ userId, refreshSignal }: UserInterestsProps) {
	const { colors } = useAppTheme();
	const [about, setAbout] = useState<AdminUserInterests | null>(null);
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		let current = true;
		setAbout(null);
		setFailed(false);
		adminUserService.getInterests(userId)
			.then((loaded) => { if (current) setAbout(loaded); })
			.catch((error: unknown) => {
				console.error('[UserInterests] Error:', error);
				if (current) setFailed(true);
			});
		return () => { current = false; };
	}, [refreshSignal, userId]);

	if (failed) return <Text style={[type.body, { color: colors.destructiveText }]}>Interests and skills could not be loaded. Pull down to try again.</Text>;
	if (!about) return <ActivityIndicator color={colors.accent} accessibilityLabel="Loading interests and skills" />;
	return (
		<>
			<ChipGroup title="Interests" values={about.interests} />
			<ChipGroup title="Skills" values={about.skills} />
		</>
	);
}
