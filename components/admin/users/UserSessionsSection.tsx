import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminListRow from '@/components/admin/AdminListRow';
import AdminState from '@/components/admin/AdminState';
import { space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { adminUserService, type AdminUserSession } from '@/lib/services/AdminUserService';

const PREVIEW_COUNT = 3;

type UserSessionsSectionProps = {
	userId: string;
	/** Shown in the confirmation, e.g. "@ana". */
	handle: string;
	refreshSignal: number;
};

const deviceLabel = (session: AdminUserSession): string => session.deviceName || session.browser || session.platform.toUpperCase() || 'Device';
const isKnown = (value: string): boolean => Boolean(value) && value !== 'Unknown';

/** Devices a member is signed in on. It mounts only while its section is open, so nothing loads before that. */
export default function UserSessionsSection({ userId, handle, refreshSignal }: UserSessionsSectionProps) {
	const { colors } = useAppTheme();
	const [sessions, setSessions] = useState<AdminUserSession[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [showAll, setShowAll] = useState(false);
	const [pending, setPending] = useState<AdminUserSession | 'all' | null>(null);
	const [busy, setBusy] = useState(false);
	const [actionError, setActionError] = useState('');
	const [message, setMessage] = useState('');
	const requestRef = useRef(0);

	const load = useCallback(async () => {
		const requestId = ++requestRef.current;
		setLoading(true);
		setError('');
		try {
			const loaded = await adminUserService.getSessions(userId);
			if (requestRef.current === requestId) setSessions(loaded);
		} catch (loadError: unknown) {
			console.error('[UserSessionsSection.load] Error:', loadError);
			if (requestRef.current === requestId) setError(loadError instanceof Error ? loadError.message : 'Devices could not be loaded.');
		} finally {
			if (requestRef.current === requestId) setLoading(false);
		}
	}, [userId]);

	useEffect(() => {
		void load();
	}, [load, refreshSignal]);

	const handleAsk = (target: AdminUserSession | 'all') => {
		setActionError('');
		setMessage('');
		setPending(target);
	};

	const handleConfirm = async () => {
		if (!pending || busy) return;
		setBusy(true);
		setActionError('');
		try {
			if (pending === 'all') {
				const count = await adminUserService.revokeAllSessions(userId);
				setSessions([]);
				setMessage(`Signed out of ${count} ${count === 1 ? 'device' : 'devices'}.`);
			} else {
				await adminUserService.revokeSession(userId, pending.id);
				setSessions((current) => current.filter((session) => session.id !== pending.id));
				setMessage(`${deviceLabel(pending)} was signed out.`);
			}
			setPending(null);
		} catch (revokeError: unknown) {
			console.error('[UserSessionsSection.handleConfirm] Error:', revokeError);
			setActionError(revokeError instanceof Error ? revokeError.message : 'The device could not be signed out.');
		} finally {
			setBusy(false);
		}
	};

	if (loading && sessions.length === 0) return <ActivityIndicator color={colors.accent} accessibilityLabel="Loading devices" style={{ marginVertical: space.lg }} />;
	if (error) return <AdminState kind="inlineError" message={error} onRetry={() => void load()} retrying={loading} />;

	const visibleSessions = showAll ? sessions : sessions.slice(0, PREVIEW_COUNT);
	return (
		<View style={{ gap: space.sm }}>
			{message ? (
				<Text accessibilityLiveRegion="polite" style={[type.body, { color: colors.accentText }]}>
					{message}
				</Text>
			) : null}
			{sessions.length === 0 ? <Text style={[type.body, { color: colors.mutedText }]}>No signed-in devices found.</Text> : null}
			{visibleSessions.map((session) => (
				<AdminListRow
					key={session.id}
					title={deviceLabel(session)}
					subtitle={[isKnown(session.location) ? session.location : '', isKnown(session.ip) ? session.ip : ''].filter(Boolean).join(' · ') || undefined}
					meta={[session.lastActiveAtMs ? `Active ${new Date(session.lastActiveAtMs).toLocaleDateString()}` : '', session.loginMethod === 'qr_code' ? 'QR sign-in' : ''].filter(Boolean).join(' · ') || undefined}
					leading={{ kind: 'icon', name: session.platform === 'ios' || session.platform === 'android' ? 'smartphone' : session.platform === 'desktop' || session.deviceType === 'desktop' ? 'monitor' : 'globe' }}
					inlineAction={{ key: 'sign-out', label: 'Sign out', icon: 'log-out', tone: 'danger', onPress: () => handleAsk(session) }}
				/>
			))}
			{sessions.length > PREVIEW_COUNT ? (
				<AdminButton label={showAll ? 'Show fewer' : `Show all (${sessions.length})`} tone="neutral" fullWidth onPress={() => setShowAll((current) => !current)} />
			) : null}
			{sessions.length > 0 ? <AdminButton label="Sign out of all devices" icon="log-out" tone="danger" fullWidth onPress={() => handleAsk('all')} /> : null}
			<AdminDialog
				visible={pending !== null}
				tone="danger"
				icon="log-out"
				title={pending === 'all' ? 'Sign out of all devices?' : 'Sign out of this device?'}
				description={
					pending === 'all'
						? `${handle} is signed out everywhere and has to sign in again.`
						: pending
							? `${handle} is signed out of ${deviceLabel(pending)} and has to sign in again there.`
							: undefined
				}
				confirmLabel="Sign out"
				busy={busy}
				onConfirm={() => void handleConfirm()}
				onClose={() => setPending(null)}
			>
				{actionError ? <AdminState kind="inlineError" message={actionError} /> : null}
			</AdminDialog>
		</View>
	);
}
