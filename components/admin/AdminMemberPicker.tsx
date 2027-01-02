import { useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminPressable from '@/components/admin/AdminPressable';
import UserAvatar from '@/components/ui/UserAvatar';
import { ADMIN_MIN_TOUCH, radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { usePeopleSearch } from '@/lib/hooks/usePeopleSearch';

export type AdminPickedMember = { userId: string; name: string; userName: string; profileImage: string };

type AdminMemberPickerProps = {
	label: string;
	value: AdminPickedMember | null;
	onChange: (member: AdminPickedMember | null) => void;
	disabled?: boolean;
	/** People who cannot be chosen, e.g. the current holder. */
	excludeIds?: readonly string[];
};

/** Finds one member by name or username, inside an admin dialog or form. */
export default function AdminMemberPicker({ label, value, onChange, disabled = false, excludeIds = [] }: AdminMemberPickerProps) {
	const { colors } = useAppTheme();
	const [text, setText] = useState('');
	const { people, isSearching, hasError } = usePeopleSearch(text);
	const matches = people.filter((person) => !excludeIds.includes(person.uid));
	const hasQuery = text.trim().length >= 2;

	if (value) {
		return (
			<View style={{ gap: space.xs }}>
				<Text style={[type.label, { color: colors.mutedText }]}>{label}</Text>
				<View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control }}>
					<UserAvatar userId={value.userId} profileImage={value.profileImage || null} firstName={value.name} size={36} />
					<View style={{ flex: 1 }}>
						<Text style={[type.bodyStrong, { color: colors.text }]}>{value.name}</Text>
						{value.userName ? <Text style={[type.meta, { color: colors.mutedText }]}>@{value.userName}</Text> : null}
					</View>
					<AdminButton label="Change" disabled={disabled} accessibilityLabel={`Change ${label.toLowerCase()}`} onPress={() => onChange(null)} />
				</View>
			</View>
		);
	}

	return (
		<View style={{ gap: space.xs }}>
			<Text style={[type.label, { color: colors.mutedText }]}>{label}</Text>
			<TextInput
				value={text}
				onChangeText={setText}
				editable={!disabled}
				autoCapitalize="none"
				autoCorrect={false}
				placeholder="Type a name or username"
				placeholderTextColor={colors.mutedText}
				accessibilityLabel={label}
				style={[type.body, { minHeight: ADMIN_MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text }]}
			/>
			{isSearching ? <ActivityIndicator color={colors.accent} accessibilityLabel="Searching" /> : null}
			{hasError ? <Text style={[type.meta, { color: colors.destructiveText }]}>The search did not work. Try again.</Text> : null}
			{hasQuery && !isSearching && !hasError && matches.length === 0 ? <Text style={[type.meta, { color: colors.mutedText }]}>No member found.</Text> : null}
			{matches.map((person) => {
				const name = `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim() || person.userName || 'Member';
				return (
					<AdminPressable
						key={person.uid}
						disabled={disabled}
						accessibilityRole="button"
						accessibilityLabel={`Choose ${name}`}
						onPress={() => {
							onChange({ userId: person.uid, name, userName: person.userName ?? '', profileImage: person.profilePicture ?? '' });
							setText('');
						}}
						style={({ pressed }) => ({ minHeight: ADMIN_MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md, opacity: pressed ? 0.7 : 1, backgroundColor: colors.control })}
					>
						<UserAvatar userId={person.uid} profileImage={person.profilePicture ?? null} firstName={name} size={32} />
						<View style={{ flex: 1 }}>
							<Text style={[type.bodyStrong, { color: colors.text }]}>{name}</Text>
							{person.userName ? <Text style={[type.meta, { color: colors.mutedText }]}>@{person.userName}</Text> : null}
						</View>
					</AdminPressable>
				);
			})}
		</View>
	);
}
