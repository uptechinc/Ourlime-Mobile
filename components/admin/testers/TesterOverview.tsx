import { useState } from 'react';
import { Clipboard, Share, TextInput, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminSection from '@/components/admin/AdminSection';
import AdminStatCard, { AdminStatGrid } from '@/components/admin/AdminStatCard';
import { radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { AdminBetaCounts, AdminBetaRecord } from '@/lib/services/AdminWorkspaceService';

type InvitationStatus = 'invited' | 'expired' | 'revoked';
type TesterOverviewProps = {
	/** Null while they load or when they could not be counted; the cards are then left out. */
	counts: AdminBetaCounts | null;
	/** Every loaded record. Invitations are counted from these, because an ended one is still stored as invited. */
	records: readonly AdminBetaRecord[];
	onSelect: (status: keyof AdminBetaCounts | InvitationStatus) => void;
};

const COUNT_LABELS: readonly { key: keyof AdminBetaCounts; label: string }[] = [
	{ key: 'applications', label: 'Pending applications' },
	{ key: 'approved', label: 'Approved' },
	{ key: 'rejected', label: 'Rejected' },
	{ key: 'registered', label: 'Registered' },
	{ key: 'suspended', label: 'Suspended' },
	{ key: 'removed', label: 'Removed' },
];

const INVITATION_LABELS: readonly { key: InvitationStatus; label: string }[] = [
	{ key: 'invited', label: 'Invited' },
	{ key: 'expired', label: 'Invitations expired' },
	{ key: 'revoked', label: 'Invitations revoked' },
];
/** The list holds at most this many invitations; with more, the numbers show a plus. */
const INVITATION_LIMIT = 100;

/** The website's default message (TestersManagement.tsx); keep the two in step. */
const DEFAULT_DOWNLOAD_MESSAGE = `Hi everyone!

We’re inviting members to help us test the app and provide valuable feedback as we continue improving it.

Your email has already been added to the testing list, so you can get started by following these steps:

1. Open the testing link below:
https://play.google.com/apps/internaltest/4701511258880896385

2. Accept the invitation to become a tester.

3. After accepting, you should see a message similar to: “If you don’t have this installed, install it here.”

4. Tap the blue highlighted “install it here” text to download and install the app.

Once installed, please take some time to explore the app and let us know about any bugs, issues, suggestions, or features you think could be improved.

Your feedback will be extremely helpful in making the app better for everyone. Thank you for taking the time to help us test!`;

/** Totals of the tester programme, and the message that tells testers how to get the app. */
export default function TesterOverview({ counts, records, onSelect }: TesterOverviewProps) {
	const { colors } = useAppTheme();
	const [message, setMessage] = useState(DEFAULT_DOWNLOAD_MESSAGE);

	const invitations = records.filter((record) => record.kind === 'invitation');
	const moreSuffix = invitations.length >= INVITATION_LIMIT ? '+' : '';

	const handleShare = async (): Promise<void> => {
		try {
			await Share.share({ message });
		} catch (shareError: unknown) {
			console.error('[TesterOverview.handleShare] Error:', shareError instanceof Error ? shareError.message : shareError);
			toast.error('The message could not be shared.');
		}
	};

	return (
		<>
			{counts ? (
				<AdminStatGrid>
					{COUNT_LABELS.map(({ key, label }) => <AdminStatCard key={key} label={label} value={counts[key].toLocaleString()} compact onPress={() => onSelect(key)} />)}
					{INVITATION_LABELS.map(({ key, label }) => <AdminStatCard key={key} label={label} value={`${invitations.filter((record) => record.status === key).length}${moreSuffix}`} compact onPress={() => onSelect(key)} />)}
				</AdminStatGrid>
			) : null}
			<AdminSection title="How to get the app" description="A message you can send to new testers." collapsible={{ initiallyOpen: false }}>
				<TextInput
					value={message}
					onChangeText={setMessage}
					multiline
					accessibilityLabel="Message for testers"
					style={[type.body, { minHeight: 220, padding: space.md, textAlignVertical: 'top', borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text }]}
				/>
				<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
					<AdminButton label="Copy" icon="copy" disabled={!message.trim()} onPress={() => { Clipboard.setString(message); toast.success('Message copied.'); }} />
					<AdminButton label="Share" icon="share-2" disabled={!message.trim()} onPress={() => void handleShare()} />
					<AdminButton label="Start again" icon="rotate-ccw" disabled={message === DEFAULT_DOWNLOAD_MESSAGE} onPress={() => setMessage(DEFAULT_DOWNLOAD_MESSAGE)} />
				</View>
			</AdminSection>
		</>
	);
}
