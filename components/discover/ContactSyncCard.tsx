import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, Switch, Text, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/Feather';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import CustomModal from '@/components/ui/CustomModal';
import { contactSyncService, type ContactSyncStatus } from '@/lib/services/ContactSyncService';
import ReadableColumn from '@/components/ui/ReadableColumn';

type ContactSyncCardProps = {
  /** Called after matches change so People you may know reloads. */
  onMatchesChanged: () => void;
};

type PendingAction = 'remove' | 'turnOff';
type ConfirmStage = 'idle' | 'working' | 'done';

const ACTION_COPY: Record<PendingAction, { title: string; message: string; confirm: string; doneTitle: string; doneMessage: string }> = {
  remove: {
    title: 'Remove synced contacts?',
    message: 'We will delete the list of members we found in your contacts. Sync stays on, so you can sync again at any time.',
    confirm: 'Remove',
    doneTitle: 'Synced contacts removed',
    doneMessage: 'People from your contacts will no longer be suggested until you sync again.',
  },
  turnOff: {
    title: 'Turn off contact sync?',
    message: 'We will delete the members we found in your contacts and stop suggesting people from them.',
    confirm: 'Turn off',
    doneTitle: 'Contact sync is off',
    doneMessage: 'You can turn it back on from Discover whenever you like.',
  },
};

const EXPLAINER_POINTS: { icon: string; text: string }[] = [
  { icon: 'phone', text: 'We read only the phone numbers and email addresses in your contacts. Names, photos and notes stay on your phone.' },
  { icon: 'lock', text: 'Each number and email is scrambled (hashed) on your phone before it is sent. We never upload or store your contacts.' },
  { icon: 'users', text: 'We keep only the list of Ourlime members we matched, so we can suggest them as "In your contacts".' },
  { icon: 'trash-2', text: 'You can remove synced contacts or turn sync off at any time from Discover.' },
];

function formatLastSynced(lastSyncedAt: number | null): string {
  if (!lastSyncedAt) return 'Not synced yet';
  const minutes = Math.round((Date.now() - lastSyncedAt) / 60_000);
  if (minutes < 1) return 'Last synced just now';
  if (minutes < 60) return `Last synced ${minutes} min ago`;
  return `Last synced ${new Date(lastSyncedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
}

/** Discover: the "Sync contacts" card, its explanation screen and the Remove / Turn off / find-me controls. */
export default function ContactSyncCard({ onMatchesChanged }: ContactSyncCardProps) {
  const { colors } = useAppTheme();
  const [status, setStatus] = useState<ContactSyncStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showExplainer, setShowExplainer] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [confirmStage, setConfirmStage] = useState<ConfirmStage>('idle');
  const [savingDiscoverable, setSavingDiscoverable] = useState(false);
  const supported = contactSyncService.isSupported();

  const load = useCallback(async (force = false) => {
    try {
      setStatus(await contactSyncService.getStatus(force));
      setLoadError(null);
    } catch (error: unknown) {
      console.error('[ContactSyncCard.load] Error:', error);
      setLoadError("Couldn't load contact sync");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleContinue = async () => {
    setSyncError(null);
    setIsSyncing(true);
    try {
      const permission = await contactSyncService.requestPermission();
      if (permission !== 'granted') {
        setPermissionDenied(true);
        return;
      }
      setPermissionDenied(false);
      setStatus(await contactSyncService.sync());
      setShowExplainer(false);
      onMatchesChanged();
    } catch (error: unknown) {
      console.error('[ContactSyncCard.handleContinue] Error:', error);
      setSyncError(error instanceof Error && error.message ? error.message : 'Your contacts could not be synced. Please try again.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncAgain = async () => {
    const permission = await contactSyncService.getPermission();
    if (permission !== 'granted') {
      setShowExplainer(true);
      return;
    }
    setSyncError(null);
    setIsSyncing(true);
    try {
      setStatus(await contactSyncService.sync());
      onMatchesChanged();
    } catch (error: unknown) {
      console.error('[ContactSyncCard.handleSyncAgain] Error:', error);
      setSyncError(error instanceof Error && error.message ? error.message : 'Your contacts could not be synced. Please try again.');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setConfirmStage('working');
    try {
      setStatus(pendingAction === 'remove' ? await contactSyncService.remove() : await contactSyncService.turnOff());
      setConfirmStage('done');
      onMatchesChanged();
    } catch (error: unknown) {
      console.error('[ContactSyncCard.handleConfirmAction] Error:', error);
      setSyncError('Contact sync could not be updated. Please try again.');
      setPendingAction(null);
      setConfirmStage('idle');
    }
  };

  const handleCloseConfirm = () => {
    if (confirmStage === 'working') return;
    setPendingAction(null);
    setConfirmStage('idle');
  };

  const handleToggleDiscoverable = async (discoverable: boolean) => {
    setSavingDiscoverable(true);
    try {
      setStatus(await contactSyncService.setDiscoverable(discoverable));
    } catch (error: unknown) {
      console.error('[ContactSyncCard.handleToggleDiscoverable] Error:', error);
      setSyncError('Your setting could not be saved. Please try again.');
    } finally {
      setSavingDiscoverable(false);
    }
  };

  const copy = pendingAction ? ACTION_COPY[pendingAction] : null;
  const buttonStyle = { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border, marginRight: 8, marginTop: 8 } as const;

  return (
    <View style={{ marginHorizontal: 16, marginBottom: 16, padding: 14, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
        <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: colors.successSurface, alignItems: 'center', justifyContent: 'center', marginRight: 12 }}>
          <Icon name="book" size={20} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>
            {!status?.enabled ? 'Find people you know' : status.lastSyncedAt !== null ? 'Contacts synced' : 'Contact sync is on'}
          </Text>
          {!supported ? (
            <Text style={{ fontSize: 13, color: colors.mutedText, marginTop: 2 }}>Update Ourlime from the store to sync your contacts.</Text>
          ) : loadError ? (
            <TouchableOpacity onPress={() => void load(true)} accessibilityRole="button" accessibilityLabel="Retry loading contact sync">
              <Text style={{ fontSize: 13, color: colors.destructiveText, marginTop: 2 }}>{loadError} · <Text style={{ color: colors.accent, fontWeight: '700' }}>Retry</Text></Text>
            </TouchableOpacity>
          ) : status === null ? (
            <Text style={{ fontSize: 13, color: colors.mutedText, marginTop: 2 }}>Checking contact sync...</Text>
          ) : status.enabled && status.lastSyncedAt === null ? (
            <Text style={{ fontSize: 13, color: colors.mutedText, marginTop: 2 }}>Nothing from your contacts is stored. Sync again to find people you know.</Text>
          ) : status.enabled ? (
            <Text style={{ fontSize: 13, color: colors.mutedText, marginTop: 2 }}>
              {status.matchCount} {status.matchCount === 1 ? 'person' : 'people'} found · {formatLastSynced(status.lastSyncedAt)}
            </Text>
          ) : (
            <Text style={{ fontSize: 13, color: colors.mutedText, marginTop: 2 }}>Sync your contacts to see who you know on Ourlime.</Text>
          )}
        </View>
      </View>

      {supported && status && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
          {status.enabled ? (
            <>
              <TouchableOpacity onPress={() => void handleSyncAgain()} disabled={isSyncing} style={[buttonStyle, { backgroundColor: colors.accent, borderColor: colors.accent }]} accessibilityRole="button" accessibilityLabel="Sync contacts again">
                {isSyncing ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Text style={{ fontSize: 12, fontWeight: '700', color: colors.onAccent }}>Sync again</Text>}
              </TouchableOpacity>
              {status.lastSyncedAt !== null && (
                <TouchableOpacity onPress={() => setPendingAction('remove')} style={buttonStyle} accessibilityRole="button" accessibilityLabel="Remove synced contacts">
                  <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }}>Remove</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={() => setPendingAction('turnOff')} style={buttonStyle} accessibilityRole="button" accessibilityLabel="Turn off contact sync">
                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.destructiveText }}>Turn off</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity onPress={() => setShowExplainer(true)} style={[buttonStyle, { backgroundColor: colors.accent, borderColor: colors.accent }]} accessibilityRole="button" accessibilityLabel="Sync contacts">
              <Text style={{ fontSize: 12, fontWeight: '700', color: colors.onAccent }}>Sync contacts</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {status && (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={{ flex: 1, fontSize: 12, color: colors.mutedText, marginRight: 8 }}>Let people who have my phone number or email find me</Text>
          <Switch
            value={status.discoverable}
            onValueChange={(value) => void handleToggleDiscoverable(value)}
            disabled={savingDiscoverable}
            trackColor={{ true: colors.accent, false: colors.border }}
            accessibilityLabel="Let people who have my phone number or email find me"
          />
        </View>
      )}

      {syncError && !showExplainer ? <Text accessibilityRole="alert" style={{ fontSize: 12, color: colors.destructiveText, marginTop: 8 }}>{syncError}</Text> : null}

      <Modal
        visible={showExplainer}
        animationType="slide"
        statusBarTranslucent
        navigationBarTranslucent
        presentationStyle="overFullScreen"
        onRequestClose={() => { if (!isSyncing) setShowExplainer(false); }}
      ><ReadableColumn>
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
          <ScrollView contentContainerStyle={{ padding: 24, flexGrow: 1 }}>
            <View style={{ width: 64, height: 64, borderRadius: 22, backgroundColor: colors.successSurface, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
              <Icon name="book" size={30} color={colors.accent} />
            </View>
            <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }}>Find people you know</Text>
            <Text style={{ fontSize: 15, color: colors.mutedText, marginTop: 8, lineHeight: 21 }}>
              Sync your phone contacts and we will suggest Ourlime members you already know. Here is how we protect your contacts:
            </Text>
            {EXPLAINER_POINTS.map((point) => (
              <View key={point.icon} style={{ flexDirection: 'row', marginTop: 18 }}>
                <Icon name={point.icon} size={18} color={colors.accent} style={{ marginTop: 2, marginRight: 12 }} />
                <Text style={{ flex: 1, fontSize: 14, color: colors.text, lineHeight: 20 }}>{point.text}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 13, color: colors.mutedText, marginTop: 18, lineHeight: 19 }}>
              Next, your phone will ask whether Ourlime may access your contacts.
            </Text>
            {permissionDenied ? (
              <View accessibilityRole="alert" style={{ marginTop: 16, padding: 12, borderRadius: 14, backgroundColor: colors.warningSurface }}>
                <Text style={{ fontSize: 13, color: colors.warningText }}>Contact access is off for Ourlime. Turn it on in your phone settings to sync.</Text>
                <TouchableOpacity onPress={() => void Linking.openSettings()} accessibilityRole="button" accessibilityLabel="Open settings">
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.warningText, marginTop: 6 }}>Open settings</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {syncError ? <Text accessibilityRole="alert" style={{ fontSize: 13, color: colors.destructiveText, marginTop: 12 }}>{syncError}</Text> : null}
            <View style={{ flex: 1 }} />
            <TouchableOpacity
              onPress={() => void handleContinue()}
              disabled={isSyncing}
              style={{ marginTop: 24, paddingVertical: 14, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center' }}
              accessibilityRole="button"
              accessibilityLabel="Continue and sync contacts"
            >
              {isSyncing ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ fontSize: 15, fontWeight: '800', color: colors.onAccent }}>Continue</Text>}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowExplainer(false)} disabled={isSyncing} style={{ marginTop: 10, paddingVertical: 12, alignItems: 'center' }} accessibilityRole="button" accessibilityLabel="Not now">
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.mutedText }}>Not now</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </ReadableColumn></Modal>

      {copy && (
        <CustomModal
          visible
          type={confirmStage === 'done' ? 'success' : 'danger'}
          title={confirmStage === 'done' ? copy.doneTitle : confirmStage === 'working' ? 'Please wait...' : copy.title}
          message={confirmStage === 'done' ? copy.doneMessage : copy.message}
          confirmText={confirmStage === 'done' ? 'Close' : copy.confirm}
          cancelText={confirmStage === 'done' ? undefined : 'Cancel'}
          isLoading={confirmStage === 'working'}
          onConfirm={confirmStage === 'done' ? handleCloseConfirm : () => void handleConfirmAction()}
          onCancel={handleCloseConfirm}
          onClose={handleCloseConfirm}
        />
      )}
    </View>
  );
}
