import { Text, View } from 'react-native';
import AdminSection from '@/components/admin/AdminSection';
import { getAdminTone, radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ReportConversationEntry } from '@/lib/types/reportHistory';

type ReportConversationSectionProps = {
	messages: ReportConversationEntry[];
	isGroup: boolean;
	targetId: string;
	reporterId: string;
	reporterName: string;
	reportedUserId: string | null;
	reportedUserName: string;
};

const attachmentLabel = (entry: ReportConversationEntry): string => {
	if (entry.fileName) return `Attachment: ${entry.fileName}`;
	if (entry.type === 'sticker') return 'Sticker';
	if (entry.type === 'voiceNote') return 'Voice message';
	return entry.message ? '' : 'Attachment';
};

/** The messages saved around a reported chat message, or the newest ones of a reported group. */
export default function ReportConversationSection({ messages, isGroup, targetId, reporterId, reporterName, reportedUserId, reportedUserName }: ReportConversationSectionProps) {
	const { colors } = useAppTheme();
	const danger = getAdminTone(colors, 'danger');

	const senderOf = (entry: ReportConversationEntry): string => {
		const name = entry.senderId && entry.senderId === reporterId
			? `${reporterName} (reporter)`
			: entry.senderId && entry.senderId === reportedUserId
				? `${reportedUserName} (reported)`
				: entry.senderName || entry.senderId || 'Member';
		return entry.claimedSenderName ? `${name}, imported as from "${entry.claimedSenderName}"` : name;
	};

	return (
		<AdminSection
			title={isGroup ? 'Newest messages' : 'Conversation'}
			description={isGroup ? 'Saved when the group was reported. Its members were not told.' : 'Messages around the reported one, saved with the report.'}
			collapsible={{ initiallyOpen: true }}
		>
			{messages.length === 0 ? <Text style={[type.body, { color: colors.mutedText }]}>{isGroup ? 'The group had no messages.' : 'No other messages were saved.'}</Text> : null}
			{messages.map((entry) => {
				const isReported = entry.id === targetId;
				const extra = attachmentLabel(entry);
				return (
					<View
						key={entry.id}
						style={{ gap: space.xs, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: isReported ? danger.border : colors.border, backgroundColor: isReported ? danger.soft : colors.control }}
					>
						<View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
							<Text style={[type.bodyStrong, { flex: 1, color: colors.text }]}>{senderOf(entry)}</Text>
							{entry.atMs ? <Text style={[type.meta, { color: colors.mutedText }]}>{new Date(entry.atMs).toLocaleString()}</Text> : null}
						</View>
						{entry.message ? (
							<Text selectable style={[type.body, { color: colors.text }]}>
								{entry.message}
							</Text>
						) : null}
						{extra ? <Text style={[type.meta, { color: colors.secondaryText }]}>{extra}</Text> : null}
						{isReported ? <Text style={[type.label, { color: danger.text }]}>Reported message</Text> : null}
					</View>
				);
			})}
		</AdminSection>
	);
}
