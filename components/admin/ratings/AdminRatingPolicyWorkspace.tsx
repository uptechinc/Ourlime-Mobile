import { useCallback, useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminScreen from '@/components/admin/AdminScreen';
import AdminSection from '@/components/admin/AdminSection';
import AdminState from '@/components/admin/AdminState';
import AdminStatusPill from '@/components/admin/AdminStatusPill';
import { ADMIN_MIN_TOUCH, radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { adminRatingModerationService } from '@/lib/services/AdminRatingModerationService';
import {
	RATING_CATEGORY_KEY_MAX, RATING_LIMITS, RATING_MINIMUM_PUBLIC_COUNT_MAX, RATING_RESTRICTED_CATEGORY_LIMIT, RATING_SUGGESTED_RESTRICTED_CATEGORIES,
	normalizeRatingCategoryKey, type GetRatingPolicyResponse, type RatingPolicyChange,
} from '@/lib/types/ratings';

const describeChange = (change: RatingPolicyChange): string => [
	change.added.length ? `Paused ${change.added.join(', ')}` : '',
	change.removed.length ? `Reopened ${change.removed.join(', ')}` : '',
	change.minimumPublicCount ? `Minimum ${change.minimumPublicCount.from} to ${change.minimumPublicCount.to}` : '',
].filter(Boolean).join(' · ') || 'No change';

/** Which categories take no ratings, and how many ratings an average needs. Read-only while the server switch is off. */
export default function AdminRatingPolicyWorkspace() {
	const { colors } = useAppTheme();
	const [data, setData] = useState<GetRatingPolicyResponse | null>(null);
	const [categories, setCategories] = useState<string[]>([]);
	const [minimum, setMinimum] = useState(1);
	const [entry, setEntry] = useState('');
	const [reason, setReason] = useState('');
	const [error, setError] = useState('');
	const [refreshing, setRefreshing] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const load = useCallback(async (): Promise<void> => {
		setError('');
		try {
			const response = await adminRatingModerationService.getRatingPolicy();
			setData(response);
			setCategories([...response.policy.restrictedCategories]);
			setMinimum(response.policy.minimumPublicCount);
		} catch (loadError: unknown) {
			setError(loadError instanceof Error ? loadError.message : 'The rating policy could not be loaded.');
		}
	}, []);
	useEffect(() => { void load(); }, [load]);
	const handleRefresh = async (): Promise<void> => {
		setRefreshing(true);
		await load();
		setRefreshing(false);
	};

	const policy = data?.policy;
	const canEdit = data?.enabled === true && !busy;
	const added = categories.filter((key) => !policy?.restrictedCategories.includes(key));
	const removed = (policy?.restrictedCategories ?? []).filter((key) => !categories.includes(key));
	const isDirty = Boolean(policy) && (added.length > 0 || removed.length > 0 || minimum !== policy?.minimumPublicCount);
	const isFull = categories.length >= RATING_RESTRICTED_CATEGORY_LIMIT;
	const entryKey = normalizeRatingCategoryKey(entry);

	const handleAdd = (value: string): void => {
		const key = normalizeRatingCategoryKey(value);
		if (!key || isFull || categories.includes(key)) return;
		setCategories((current) => [...current, key].sort());
		setEntry('');
	};
	const handleSave = async (): Promise<void> => {
		if (!policy || busy) return;
		setBusy(true);
		setSaveError(null);
		try {
			const response = await adminRatingModerationService.updateRatingPolicy({ expectedRevision: policy.revision, restrictedCategories: [...categories].sort(), minimumPublicCount: minimum, ...(reason.trim() ? { reason: reason.trim() } : {}) });
			setData((current) => (current ? { ...current, policy: response.policy, history: response.change ? [response.change, ...current.history].slice(0, 10) : current.history } : current));
			setCategories([...response.policy.restrictedCategories]);
			setMinimum(response.policy.minimumPublicCount);
			setReason('');
			setConfirming(false);
			toast.success('Rating policy saved.');
		} catch (failure: unknown) {
			setSaveError(failure instanceof Error ? failure.message : 'The rating policy could not be saved.');
		} finally {
			setBusy(false);
		}
	};

	return (
		<AdminScreen
			title="Rating policy"
			subtitle="Paused categories and averages"
			backFallback="/admin/moderation"
			keyboardAware
			state={data ? { kind: 'ready' } : error ? { kind: 'error', message: error } : { kind: 'loading', variant: 'detail' }}
			refreshing={refreshing}
			onRefresh={handleRefresh}
			footer={data?.enabled ? (
				<>
					<AdminButton label="Undo changes" disabled={!isDirty || busy} onPress={() => { if (policy) { setCategories([...policy.restrictedCategories]); setMinimum(policy.minimumPublicCount); } }} style={{ flex: 1 }} />
					<AdminButton label="Save…" tone="positive" emphasis="primary" disabled={!isDirty || busy} onPress={() => { setSaveError(null); setConfirming(true); }} style={{ flex: 1 }} />
				</>
			) : undefined}
		>
			{data && policy ? (
				<View style={{ gap: space.lg }}>
					{error ? <AdminState kind="inlineError" message={error} onRetry={() => void load()} /> : null}
					<AdminSection title={data.enabled ? 'Rating policy is on' : 'Rating policy is off'} tone={data.enabled ? 'neutral' : 'pending'}>
						<Text style={[type.body, { color: colors.secondaryText }]}>
							{data.enabled
								? 'A paused category takes no new ratings or edits. Earlier ratings stay visible and the average is hidden. Nothing is deleted.'
								: 'This is switched off on the server, so nothing here has an effect and it cannot be changed.'}
						</Text>
					</AdminSection>

					<AdminSection title="Paused categories" description={`Up to ${RATING_RESTRICTED_CATEGORY_LIMIT}. Capital letters do not matter.`}>
						{categories.length === 0 ? <Text style={[type.body, { color: colors.mutedText }]}>No category is paused.</Text> : null}
						{categories.map((key) => (
							<View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
								<Text style={[type.bodyStrong, { flex: 1, color: colors.text }]}>{key}</Text>
								{added.includes(key) ? <AdminStatusPill label="New" tone="pending" /> : null}
								{data.enabled ? <AdminButton label="Reopen" disabled={!canEdit} accessibilityLabel={`Reopen ${key}`} onPress={() => setCategories((current) => current.filter((value) => value !== key))} /> : null}
							</View>
						))}
						{data.enabled ? (
							<>
								<TextInput
									value={entry}
									onChangeText={setEntry}
									editable={canEdit}
									maxLength={RATING_CATEGORY_KEY_MAX}
									autoCapitalize="none"
									placeholder="Category name"
									placeholderTextColor={colors.mutedText}
									accessibilityLabel="Category to pause"
									onSubmitEditing={() => handleAdd(entry)}
									style={[type.body, { minHeight: ADMIN_MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text }]}
								/>
								<AdminButton label="Add category" icon="plus" disabled={!canEdit || !entryKey || isFull || categories.includes(entryKey)} onPress={() => handleAdd(entry)} />
								<Text style={[type.label, { color: colors.mutedText }]}>Suggestions</Text>
								<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
									{RATING_SUGGESTED_RESTRICTED_CATEGORIES.filter((key) => !categories.includes(key)).map((key) => (
										<AdminButton key={key} label={key} icon="plus" disabled={!canEdit || isFull} accessibilityLabel={`Pause ${key}`} onPress={() => handleAdd(key)} />
									))}
								</View>
							</>
						) : null}
					</AdminSection>

					<AdminSection title="Ratings needed for an average" description="With fewer, members see “Not enough ratings yet”.">
						<View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
							{data.enabled ? <AdminButton label="Less" icon="minus" disabled={!canEdit || minimum <= 1} accessibilityLabel="One rating less" onPress={() => setMinimum((current) => Math.max(1, current - 1))} /> : null}
							<Text accessibilityLabel={`${minimum} ratings needed`} style={[type.title, { color: colors.text }]}>{minimum}</Text>
							{data.enabled ? <AdminButton label="More" icon="plus" disabled={!canEdit || minimum >= RATING_MINIMUM_PUBLIC_COUNT_MAX} accessibilityLabel="One rating more" onPress={() => setMinimum((current) => Math.min(RATING_MINIMUM_PUBLIC_COUNT_MAX, current + 1))} /> : null}
						</View>
					</AdminSection>

					<AdminSection title="Latest changes">
						{data.history.length === 0 ? <Text style={[type.body, { color: colors.mutedText }]}>No changes yet.</Text> : null}
						{data.history.map((change) => (
							<View key={change.id}>
								<Text style={[type.body, { color: colors.text }]}>{describeChange(change)}</Text>
								<Text style={[type.meta, { color: colors.mutedText }]}>{[new Date(change.at).toLocaleString(), change.reason ?? ''].filter(Boolean).join(' · ')}</Text>
							</View>
						))}
					</AdminSection>
				</View>
			) : null}
			<AdminDialog
				visible={confirming}
				title="Save the rating policy?"
				description={[
					added.length ? `Pause: ${added.join(', ')}. New ratings and edits stop, and the average is hidden.` : '',
					removed.length ? `Reopen: ${removed.join(', ')}. Ratings and averages come back.` : '',
					policy && minimum !== policy.minimumPublicCount ? `An average needs ${minimum} ${minimum === 1 ? 'rating' : 'ratings'} instead of ${policy.minimumPublicCount}.` : '',
				].filter(Boolean).join('\n')}
				confirmLabel="Save"
				tone="positive"
				busy={busy}
				confirmDisabled={reason.trim().length > RATING_LIMITS.moderationReason}
				onConfirm={() => void handleSave()}
				onClose={() => { if (!busy) setConfirming(false); }}
			>
				<AdminReasonField label="Reason (optional, kept in the record)" value={reason} onChangeText={(next) => { setReason(next); setSaveError(null); }} maxLength={RATING_LIMITS.moderationReason} editable={!busy} error={saveError} />
			</AdminDialog>
		</AdminScreen>
	);
}
