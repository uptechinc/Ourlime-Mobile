import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { BarChart3, CheckCircle2, ChevronDown, Eye, EyeOff, Flag, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { CommunityPoll } from '@/lib/types/community';
import type { CommunityPollDraft, PollLifecycle } from '@/lib/types/polls';
import type { ResourceState } from '@/lib/types/resourceState';
import CustomModal from '@/components/ui/CustomModal';
import { CommunityPollsWorkspaceSkeleton } from './CommunityWorkspaceSkeletons';
import CommunityPollComposer from '@/components/polls/CommunityPollComposer';
import PollManageActions from '@/components/polls/PollManageActions';
import { HiddenResultsNote, PollResultsTable, PollStateBadge, ResultsViewToggle } from '@/components/polls/PollResultsTable';
import { communityPollService } from '@/lib/services/CommunityPollService';
import { pollSettingsService } from '@/lib/services/PollSettingsService';
import { pollVoteErrorMessage, pollVoteService } from '@/lib/services/PollVoteService';

type CommunityPollsWorkspaceProps = {
	resource: ResourceState<CommunityPoll[]>;
	communityId: string;
	/** The signed-in user; a poll's creator can see who voted for what. */
	viewerId: string;
	canCreate: boolean;
	createRequestKey: number;
	/** Called once a create request has opened the composer, so a later remount does not open it again. */
	onCreateRequestHandled: () => void;
	onRetry: () => void;
	onCreate: (draft: CommunityPollDraft) => Promise<void>;
	onVote: (pollId: string, optionIndex: number) => Promise<void>;
	onDelete: (poll: CommunityPoll) => void;
	onReport: (poll: CommunityPoll) => void;
};

export default function CommunityPollsWorkspace({
	resource,
	communityId,
	viewerId,
	canCreate,
	createRequestKey,
	onCreateRequestHandled,
	onRetry,
	onCreate,
	onVote,
	onDelete,
	onReport,
}: CommunityPollsWorkspaceProps) {
	const { colors } = useAppTheme();
	const [createVisible, setCreateVisible] = useState(false);
	const [busy, setBusy] = useState(false);
	const [feedback, setFeedback] = useState<string | null>(null);
	const [openResponsesPollId, setOpenResponsesPollId] = useState<string | null>(null);
	const [showArchived, setShowArchived] = useState(false);

	useEffect(() => {
		if (createRequestKey > 0 && canCreate) {
			setCreateVisible(true);
			onCreateRequestHandled();
		}
		// Only a new request opens the composer; onCreateRequestHandled changes identity on every parent render.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [canCreate, createRequestKey]);

	if (!resource.data && (resource.status === 'hydrating' || resource.status === 'idle'))
		return <CommunityPollsWorkspaceSkeleton canCreate={canCreate} />;
	if (!resource.data && resource.status === 'error')
		return (
			<View style={{ padding: 28, alignItems: 'center' }}>
				<Text style={{ color: colors.destructiveText, textAlign: 'center' }}>
					{resource.error?.message ?? 'Polls could not be loaded.'}
				</Text>
				<TouchableOpacity onPress={onRetry} style={{ marginTop: 12, paddingHorizontal: 18, paddingVertical: 9, borderRadius: 999, backgroundColor: colors.accent }}>
					<Text style={{ color: colors.onAccent, fontWeight: '800' }}>Retry</Text>
				</TouchableOpacity>
			</View>
		);

	const polls = resource.data ?? [];
	const active = polls.filter((poll) => poll.lifecycle !== 'archived');
	const archived = polls.filter((poll) => poll.lifecycle === 'archived');
	const renderPoll = (poll: CommunityPoll) => (
		<CommunityPollCard
			key={poll.id}
			poll={poll}
			viewerId={viewerId}
			busy={busy}
			responsesOpen={openResponsesPollId === poll.id}
			onToggleResponses={() => setOpenResponsesPollId((current) => (current === poll.id ? null : poll.id))}
			onVote={(optionIndex) => {
				setBusy(true);
				void onVote(poll.id, optionIndex)
					.catch((error: unknown) => setFeedback(error instanceof Error ? error.message : 'Vote could not be saved.'))
					.then(() => setBusy(false));
			}}
			onChanged={onRetry}
			onFeedback={setFeedback}
			onDelete={() => onDelete(poll)}
			onReport={() => onReport(poll)}
		/>
	);

	return (
		<View style={{ margin: 16 }}>
			<View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
				<BarChart3 size={20} color={colors.accent} />
				<Text style={{ flex: 1, marginLeft: 7, color: colors.text, fontWeight: '900', fontSize: 18 }}>Community polls</Text>
				{canCreate ? (
					<TouchableOpacity onPress={() => setCreateVisible(true)} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, paddingVertical: 8, borderRadius: 11, backgroundColor: colors.accent }}>
						<Plus size={15} color={colors.onAccent} />
						<Text style={{ marginLeft: 4, color: colors.onAccent, fontWeight: '900', fontSize: 12 }}>Create</Text>
					</TouchableOpacity>
				) : null}
			</View>
			{active.length ? (
				active.map(renderPoll)
			) : (
				<View style={{ alignItems: 'center', padding: 30 }}>
					<BarChart3 size={40} color={colors.accent} />
					<Text style={{ marginTop: 10, color: colors.text, fontWeight: '900' }}>No polls yet</Text>
					<Text style={{ marginTop: 4, color: colors.mutedText }}>Ask the community its first question.</Text>
				</View>
			)}
			{archived.length ? (
				<View>
					<TouchableOpacity onPress={() => setShowArchived((open) => !open)} accessibilityRole="button" accessibilityState={{ expanded: showArchived }}
						style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 }}>
						<ChevronDown size={16} color={colors.icon} style={{ transform: [{ rotate: showArchived ? '180deg' : '0deg' }] }} />
						<Text style={{ color: colors.secondaryText, fontWeight: '800' }}>Archived ({archived.length})</Text>
					</TouchableOpacity>
					{showArchived ? archived.map(renderPoll) : null}
				</View>
			) : null}
			<CommunityPollComposer
				visible={createVisible}
				uid={viewerId || null}
				communityId={communityId}
				onClose={() => setCreateVisible(false)}
				eventChoices={communityPollService.eventChoicesFor(communityId)}
				onSubmit={onCreate}
			/>
			<CustomModal visible={Boolean(feedback)} title="Community poll" message={feedback ?? ''} type="error" onClose={() => setFeedback(null)} />
		</View>
	);
}

type CommunityPollCardProps = {
	poll: CommunityPoll;
	viewerId: string;
	busy: boolean;
	responsesOpen: boolean;
	onToggleResponses: () => void;
	onVote: (optionIndex: number) => void;
	onChanged: () => void;
	onFeedback: (message: string) => void;
	onDelete: () => void;
	onReport: () => void;
};

/** One Community poll or consultation: state, timing, bars or table, hidden results, manage actions, responses. */
function CommunityPollCard({ poll, viewerId, busy, responsesOpen, onToggleResponses, onVote, onChanged, onFeedback, onDelete, onReport }: CommunityPollCardProps) {
	const { colors } = useAppTheme();
	const [showTable, setShowTable] = useState(false);
	const lifecycle: PollLifecycle = poll.lifecycle ?? (poll.isExpired ? 'closed' : 'open');
	const resultsVisible = poll.resultsVisible ?? true;
	const voterCount = poll.voterCount ?? poll.totalVotes;
	const total = poll.allowMultiple ? voterCount : poll.totalVotes;
	const closesAt = poll.closesAt ? Date.parse(poll.closesAt) : Date.parse(poll.expiresAt);
	const opensAt = poll.opensAt ? Date.parse(poll.opensAt) : null;
	const timing = lifecycle === 'scheduled' ? `Opens ${pollSettingsService.formatMoment(opensAt)}`
		: lifecycle === 'open' ? `Closes ${pollSettingsService.formatMoment(closesAt)}`
			: `Closed ${pollSettingsService.formatMoment(closesAt)}`;
	const isCreator = Boolean(poll.creatorId) && poll.creatorId === viewerId;

	return (
		<View style={{ marginBottom: 13, padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
			<View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
				<View style={{ flex: 1 }}>
					<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
						<PollStateBadge lifecycle={lifecycle} />
						<Text style={{ color: colors.mutedText, fontSize: 10, fontWeight: '900' }}>
							{poll.pollType === 'consultation' ? 'CONSULTATION' : poll.allowMultiple ? 'MULTIPLE CHOICE' : 'ONE CHOICE'}
						</Text>
					</View>
					<Text style={{ marginTop: 7, color: colors.text, fontWeight: '900', fontSize: 18 }}>{poll.question}</Text>
					<Text style={{ marginTop: 4, color: colors.mutedText, fontSize: 11 }}>
						{[poll.audienceLabel, poll.resultsVisibility ? pollSettingsService.describe({ resultsVisibility: poll.resultsVisibility, anonymous: poll.anonymous === true, allowMultiple: poll.allowMultiple }) : null, poll.research?.enabled ? 'Research' : null].filter(Boolean).join(' · ')}
					</Text>
				</View>
				{!isCreator ? (
					<TouchableOpacity onPress={onReport} style={{ padding: 6 }} accessibilityLabel="Report poll"><Flag size={16} color={colors.icon} /></TouchableOpacity>
				) : null}
				{poll.permissions.canDelete ? (
					<TouchableOpacity onPress={onDelete} style={{ padding: 6 }} accessibilityLabel="Delete poll"><Trash2 size={16} color={colors.destructive} /></TouchableOpacity>
				) : null}
			</View>

			{poll.pollType === 'consultation' ? (
				<ConsultationBody poll={poll} showTable={showTable} onSubmitted={onChanged} onFeedback={onFeedback} />
			) : showTable && resultsVisible ? (
				<View style={{ marginTop: 14 }}>
					<PollResultsTable caption={poll.question} total={total} denominatorLabel={poll.allowMultiple ? 'voters' : 'votes'}
						rows={poll.options.map((option) => ({ label: option.text, votes: option.voteCount, selected: option.selectedByViewer }))} />
				</View>
			) : (
				<View style={{ marginTop: 14 }}>
					{poll.options.map((option, optionIndex) => {
						const percentage = resultsVisible && total ? Math.round((option.voteCount / total) * 100) : 0;
						return (
							<TouchableOpacity
								key={option.id}
								disabled={!poll.permissions.canVote || busy}
								onPress={() => onVote(optionIndex)}
								accessibilityRole={poll.allowMultiple ? 'checkbox' : 'radio'}
								accessibilityState={{ checked: option.selectedByViewer, disabled: !poll.permissions.canVote || busy }}
								accessibilityLabel={`${option.text}${option.selectedByViewer ? ', your vote' : ''}${resultsVisible ? `, ${option.voteCount} votes, ${percentage} percent` : ''}`}
								style={{ minHeight: 52, marginBottom: 9, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: option.selectedByViewer ? colors.accent : colors.border, backgroundColor: colors.control }}
							>
								{resultsVisible ? (
									// Theme surfaces keep the text on top of the bar at 4.5:1 or better in light and dark themes.
									<View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${percentage}%`, backgroundColor: option.selectedByViewer ? colors.successSurface : colors.disabled }} />
								) : null}
								<View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, gap: 8 }}>
									<View style={{ flex: 1 }}>
										<Text style={{ color: colors.text, fontWeight: '800' }}>{option.text}</Text>
										{option.selectedByViewer ? (
											<View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
												<CheckCircle2 size={14} color={colors.successText} />
												<Text style={{ color: colors.successText, fontSize: 12, fontWeight: '800' }}>Your vote</Text>
											</View>
										) : null}
									</View>
									{resultsVisible ? (
										<>
											<Text style={{ color: colors.text, fontWeight: '900' }}>{percentage}%</Text>
											<Text style={{ color: colors.secondaryText, fontSize: 11 }}>{option.voteCount}</Text>
										</>
									) : null}
								</View>
							</TouchableOpacity>
						);
					})}
				</View>
			)}

			{!resultsVisible && poll.resultsVisibility ? <HiddenResultsNote policy={poll.resultsVisibility} /> : null}
			{poll.eligible === false && poll.ineligibleReason && lifecycle === 'open' ? (
				<Text style={{ marginTop: 8, color: colors.mutedText, fontSize: 12 }}>{poll.ineligibleReason}</Text>
			) : null}
			<View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
				<Text style={{ flex: 1, color: colors.mutedText, fontSize: 11 }}>
					{voterCount} {voterCount === 1 ? 'participant' : 'participants'} · {timing}
				</Text>
				{resultsVisible ? <ResultsViewToggle showTable={showTable} onChange={setShowTable} /> : null}
			</View>
			<Text style={{ marginTop: 2, color: colors.mutedText, fontSize: 10 }}>Voluntary responses, not a representative sample.</Text>
			<PollManageActions kind="community" pollId={poll.id} lifecycle={lifecycle} canManage={poll.permissions.canManage === true} canExport={poll.permissions.canExport === true} onChanged={onChanged} />
			{poll.breakdown ? <BreakdownSection poll={poll} /> : null}
			{isCreator && poll.anonymous ? (
				<Text style={{ marginTop: 10, color: colors.mutedText, fontSize: 12 }}>Anonymous poll: you see totals only.</Text>
			) : isCreator && poll.pollType !== 'consultation' ? (
				<PollResponses poll={poll} isOpen={responsesOpen} onToggle={onToggleResponses} />
			) : null}
		</View>
	);
}

type ConsultationBodyProps = { poll: CommunityPoll; showTable: boolean; onSubmitted: () => void; onFeedback: (message: string) => void };

/** Answer every question, agree to the research statement when asked, then submit once. */
function ConsultationBody({ poll, showTable, onSubmitted, onFeedback }: ConsultationBodyProps) {
	const { colors } = useAppTheme();
	const [answers, setAnswers] = useState<Record<string, number[]>>({});
	const [consent, setConsent] = useState(false);
	const [submitting, setSubmitting] = useState(false);
	const questions = poll.questions ?? [];
	const canAnswer = poll.permissions.canVote && !poll.hasResponded;
	const resultsVisible = poll.resultsVisible ?? true;
	const voterCount = poll.voterCount ?? 0;
	const research = poll.research?.enabled === true;
	const complete = questions.every((question) => (answers[question.id] ?? []).length > 0);

	const toggle = (questionId: string, index: number, allowMultiple: boolean) =>
		setAnswers((current) => {
			const selected = current[questionId] ?? [];
			return { ...current, [questionId]: allowMultiple ? (selected.includes(index) ? selected.filter((value) => value !== index) : [...selected, index]) : [index] };
		});

	const submit = async () => {
		setSubmitting(true);
		try {
			await pollVoteService.castConsultation(poll.id, answers, consent);
			onSubmitted();
		} catch (error: unknown) {
			onFeedback(pollVoteErrorMessage(error));
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<View style={{ marginTop: 14, gap: 14 }}>
			{questions.map((question, questionIndex) => (
				<View key={question.id}>
					<Text style={{ color: colors.text, fontWeight: '800', marginBottom: 8 }}>
						{questionIndex + 1}. {question.text}{question.allowMultiple ? ' (choose any)' : ''}
					</Text>
					{canAnswer ? (
						question.options.map((option, index) => {
							const selected = (answers[question.id] ?? []).includes(index);
							return (
								<TouchableOpacity key={option.id} onPress={() => toggle(question.id, index, question.allowMultiple)}
									accessibilityRole={question.allowMultiple ? 'checkbox' : 'radio'} accessibilityState={{ checked: selected }}
									style={{ padding: 12, marginBottom: 7, borderRadius: 12, borderWidth: 1, borderColor: selected ? colors.accent : colors.border, backgroundColor: selected ? colors.successSurface : colors.control }}>
									<Text style={{ color: colors.text, fontWeight: selected ? '800' : '600' }}>{option.text}</Text>
								</TouchableOpacity>
							);
						})
					) : resultsVisible && showTable ? (
						<PollResultsTable caption={question.text} total={voterCount} denominatorLabel="voters"
							rows={question.options.map((option) => ({ label: option.text, votes: option.voteCount ?? 0, selected: option.selectedByViewer }))} />
					) : (
						question.options.map((option) => {
							const votes = option.voteCount ?? 0;
							const percentage = resultsVisible && voterCount ? Math.round((votes / voterCount) * 100) : 0;
							return (
								<View key={option.id} accessible accessibilityLabel={resultsVisible ? `${option.text}, ${votes} votes, ${percentage} percent` : option.text}
									style={{ padding: 12, marginBottom: 7, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: option.selectedByViewer ? colors.accent : colors.border, backgroundColor: colors.control }}>
									{resultsVisible ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${percentage}%`, backgroundColor: colors.successSurface }} /> : null}
									<View style={{ flexDirection: 'row' }}>
										<Text style={{ flex: 1, color: colors.text, fontWeight: '700' }}>{option.text}{option.selectedByViewer ? ' ✓' : ''}</Text>
										{resultsVisible ? <Text style={{ color: colors.secondaryText, fontWeight: '800' }}>{votes} · {percentage}%</Text> : null}
									</View>
								</View>
							);
						})
					)}
				</View>
			))}
			{canAnswer ? (
				<View style={{ gap: 10 }}>
					{research ? (
						<TouchableOpacity onPress={() => setConsent((value) => !value)} accessibilityRole="checkbox" accessibilityState={{ checked: consent }}
							style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 12, backgroundColor: colors.successSurface }}>
							<View style={{ width: 20, height: 20, borderRadius: 5, borderWidth: 2, borderColor: colors.accent, backgroundColor: consent ? colors.accent : 'transparent' }} />
							<Text style={{ flex: 1, color: colors.successText, fontSize: 12 }}>
								Research consent. {poll.research?.consentText} Groups smaller than 20 people are never reported.
							</Text>
						</TouchableOpacity>
					) : null}
					<TouchableOpacity disabled={submitting || !complete || (research && !consent)} onPress={() => void submit()} accessibilityRole="button"
						style={{ minHeight: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: complete && (!research || consent) ? colors.accent : colors.disabled }}>
						{submitting ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontWeight: '900' }}>Submit answers</Text>}
					</TouchableOpacity>
				</View>
			) : poll.hasResponded ? (
				<Text style={{ color: colors.accentText, fontWeight: '800' }}>You have answered this consultation.</Text>
			) : null}
		</View>
	);
}

/** Research breakdown for the creator; groups under 20 respondents are removed on the server. */
function BreakdownSection({ poll }: { poll: CommunityPoll }) {
	const { colors } = useAppTheme();
	const [open, setOpen] = useState(false);
	const breakdown = poll.breakdown;
	if (!breakdown) return null;
	return (
		<View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
			<TouchableOpacity onPress={() => setOpen((value) => !value)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
				<Text style={{ color: colors.accentText, fontWeight: '800', fontSize: 13 }}>{open ? 'Hide' : 'Show'} breakdown by “{breakdown.questionText}”</Text>
			</TouchableOpacity>
			{open ? (
				<View style={{ marginTop: 8, gap: 12 }}>
					{breakdown.groups.length === 0 ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>No group has 5 or more respondents yet.</Text> : null}
					{breakdown.groups.map((group) => (
						<View key={group.label} style={{ gap: 6 }}>
							<Text style={{ color: colors.text, fontWeight: '800' }}>{group.label} ({group.respondents} respondents)</Text>
							{group.questions.map((entry) => {
								const question = (poll.questions ?? []).find((candidate) => candidate.id === entry.id);
								return question ? (
									<PollResultsTable key={entry.id} caption={`${question.text}, ${group.label}`} total={group.respondents} denominatorLabel="voters"
										rows={question.options.map((option, index) => ({ label: option.text, votes: entry.votes[index] ?? 0 }))} />
								) : null;
							})}
						</View>
					))}
					{breakdown.suppressedGroups > 0 ? (
						<Text style={{ color: colors.mutedText, fontSize: 11 }}>{breakdown.suppressedGroups} group(s) with fewer than 5 respondents are hidden to protect privacy.</Text>
					) : null}
				</View>
			) : null}
		</View>
	);
}

type PollResponsesProps = {
	poll: CommunityPoll;
	isOpen: boolean;
	onToggle: () => void;
};

/** Web PollResponses: the poll's creator can list who chose each option (never on anonymous polls). */
function PollResponses({ poll, isOpen, onToggle }: PollResponsesProps) {
	const { colors } = useAppTheme();
	// Older cached polls may predate the responses field.
	const responses = poll.responses ?? [];
	return (
		<View
			style={{
				marginTop: 12,
				paddingTop: 10,
				borderTopWidth: 1,
				borderTopColor: colors.border,
			}}
		>
			<TouchableOpacity
				onPress={onToggle}
				accessibilityRole="button"
				style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingVertical: 4 }}
			>
				{isOpen ? (
					<EyeOff size={15} color={colors.accent} />
				) : (
					<Eye size={15} color={colors.accent} />
				)}
				<Text style={{ marginLeft: 6, color: colors.accentText, fontWeight: '800', fontSize: 13 }}>
					{isOpen ? 'Hide responses' : 'View responses'}
				</Text>
			</TouchableOpacity>
			{isOpen
				? poll.options.map((option, optionIndex) => {
						const voters = responses.filter((response) =>
							response.optionIndexes.includes(optionIndex)
						);
						return (
							<View
								key={option.id}
								style={{
									marginTop: 8,
									padding: 11,
									borderRadius: 12,
									backgroundColor: colors.control,
								}}
							>
								<Text style={{ color: colors.text, fontWeight: '800' }}>
									{option.text}
								</Text>
								<Text style={{ marginTop: 3, color: colors.mutedText, fontSize: 12 }}>
									{voters.length === 0
										? 'No responses yet'
										: voters
												.map((voter) => (voter.userName ? `@${voter.userName}` : 'A member'))
												.join(', ')}
								</Text>
							</View>
						);
					})
				: null}
		</View>
	);
}
