import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { FileCheck2, Paperclip, Upload } from 'lucide-react-native';
import { getDocumentAsync } from 'expo-document-picker';
import CustomModal from '@/components/ui/CustomModal';
import DateTimeField from '@/components/ui/DateTimeField';
import { EHubNotice } from '@/components/ehub/EHubParts';
import { SellerButton, SellerField } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { eHubSellerService } from '@/lib/services/EHubSellerService';
import {
  EHUB_CREDENTIAL_EVIDENCE_TYPES, EHUB_CREDENTIAL_TYPES,
  type EHubCredential, type EHubCredentialDisplayStatus, type EHubCredentialRequest, type EHubCredentialType,
} from '@/lib/types/ehubSeller';

type Notice = { tone: 'success' | 'error'; text: string };
type Evidence = { uri: string; name: string; mimeType: string; size: number };

const STATUS_LABELS: { [status in EHubCredentialDisplayStatus]: string } = {
  pending: 'Waiting for review', appealed: 'Appeal under review', approved: 'Checked', rejected: 'Not approved', expired: 'Expired', withdrawn: 'Withdrawn',
};

function readError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function toDateValue(date: Date | null): string | null {
  if (!date) return null;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/**
 * The website's Business documents panel (EHUB_ORG_CREDENTIALS): submit a business registration, professional licence
 * or insurance certificate with private evidence, follow the review, appeal a rejection once, or withdraw it. Only an
 * approved, unexpired check shows publicly, as a precise "checked by Ourlime" label. Renders nothing while off.
 */
export function EHubCredentialsPanel() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { features } = useEHubFeatures();
  const enabled = features.organisationCredentials;
  const [credentials, setCredentials] = useState<EHubCredential[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [type, setType] = useState<EHubCredentialType>('business_registration');
  const [issuer, setIssuer] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [issuedOn, setIssuedOn] = useState<Date | null>(null);
  const [expiresOn, setExpiresOn] = useState<Date | null>(null);
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<EHubCredential | null>(null);
  const [appealTarget, setAppealTarget] = useState<EHubCredential | null>(null);
  const [appealMessage, setAppealMessage] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setCredentials(await eHubSellerService.listCredentials());
    } catch (error: unknown) {
      console.error('[EHubCredentialsPanel.load] Error:', readError(error, 'Unknown error'));
      setLoadError(readError(error, 'Unable to load your documents.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { if (enabled) void load(); }, [enabled, load]);
  if (!enabled) return null;

  const pickEvidence = async (): Promise<void> => {
    try {
      const result = await getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: [...EHUB_CREDENTIAL_EVIDENCE_TYPES] });
      if (result.canceled) return;
      const [file] = result.assets;
      setEvidence({ uri: file.uri, name: file.name, mimeType: file.mimeType ?? '', size: file.size ?? 0 });
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'Unable to open that file.') });
    }
  };

  const run = async (request: EHubCredentialRequest, success: string): Promise<boolean> => {
    setIsWorking(true);
    setNotice(null);
    try {
      setCredentials(await eHubSellerService.manageCredentials(request));
      setNotice({ tone: 'success', text: success });
      return true;
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'Unable to update the document.') });
      return false;
    } finally {
      setIsWorking(false);
    }
  };

  const submit = async (): Promise<void> => {
    if (!evidence || isWorking) return;
    setIsWorking(true);
    setNotice(null);
    try {
      const evidencePath = await eHubSellerService.uploadCredentialEvidence(evidence.uri, evidence.mimeType, evidence.size);
      setCredentials(await eHubSellerService.manageCredentials({
        action: 'submit', type, issuer: issuer.trim(), referenceNumber: referenceNumber.trim(), issuedOn: toDateValue(issuedOn), expiresOn: toDateValue(expiresOn), evidencePath, evidenceName: evidence.name,
      }));
      setIssuer(''); setReferenceNumber(''); setIssuedOn(null); setExpiresOn(null); setEvidence(null);
      setNotice({ tone: 'success', text: 'Submitted. An Ourlime administrator will review it; you will get a notification.' });
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'Unable to submit the document.') });
    } finally {
      setIsWorking(false);
    }
  };

  const selected = EHUB_CREDENTIAL_TYPES.find((entry) => entry.value === type) ?? EHUB_CREDENTIAL_TYPES[0];
  return <View style={styles.card}>
    <View style={styles.titleRow}><FileCheck2 size={20} color={colors.accentText} /><Text accessibilityRole="header" style={styles.cardTitle}>Business documents</Text></View>
    <Text style={styles.muted}>Ask Ourlime to check a business registration, professional licence or insurance certificate. Your evidence stays private: only you and Ourlime reviewers can open it. Once checked, your storefront shows exactly what was checked and when, never a guarantee.</Text>
    <SellerField label="Document" required>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {EHUB_CREDENTIAL_TYPES.map((entry) => <Pressable key={entry.value} accessibilityRole="radio" accessibilityState={{ selected: entry.value === type, disabled: isWorking }} disabled={isWorking}
          onPress={() => setType(entry.value)} style={[styles.chip, entry.value === type ? styles.chipSelected : null]}>
          <Text style={[styles.chipText, entry.value === type ? styles.chipTextSelected : null]}>{entry.label}</Text>
        </Pressable>)}
      </View>
    </SellerField>
    <SellerField label="Issued by" required hint="e.g. Registrar General, a licensing board, your insurer">
      <TextInput value={issuer} onChangeText={setIssuer} editable={!isWorking} maxLength={120} accessibilityLabel="Issued by" placeholderTextColor={colors.mutedText} style={styles.input} />
    </SellerField>
    <SellerField label="Reference number" required hint="Kept private. You will only see its last four characters.">
      <TextInput value={referenceNumber} onChangeText={setReferenceNumber} editable={!isWorking} maxLength={80} autoCapitalize="characters" autoCorrect={false} accessibilityLabel="Reference number" style={styles.input} />
    </SellerField>
    <DateTimeField label="Issue date (optional)" mode="date" value={issuedOn} placeholder="Choose a date" maximumDate={new Date()} disabled={isWorking} onChange={setIssuedOn} onClear={() => setIssuedOn(null)} />
    <DateTimeField label="Expiry date (optional)" mode="date" value={expiresOn} placeholder="Choose a date" minimumDate={issuedOn ?? new Date()} disabled={isWorking} onChange={setExpiresOn} onClear={() => setExpiresOn(null)} />
    <Text style={styles.small}>{selected.scope} Without an expiry date, a check is shown for one year.</Text>
    <View style={styles.row}>
      <SellerButton compact variant="secondary" label={evidence ? 'Change evidence' : 'Choose evidence (PDF, JPEG, PNG)'} icon={<Paperclip size={16} color={colors.text} />} disabled={isWorking} onPress={() => void pickEvidence()} />
      {evidence ? <Text numberOfLines={1} style={[styles.small, styles.flex]}>{evidence.name}</Text> : null}
    </View>
    <SellerButton label={isWorking ? 'Submitting…' : 'Submit for review'} icon={<Upload size={17} color="#ffffff" />} isLoading={isWorking}
      disabled={isWorking || !evidence || issuer.trim().length < 2 || referenceNumber.trim().length < 2} onPress={() => void submit()} />
    {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
    {appealTarget ? <View style={styles.appeal}>
      <Text accessibilityRole="header" style={styles.name}>Appeal this decision</Text>
      <Text style={styles.small}>You can appeal once. Explain what the reviewer may have missed (10 to 1000 characters).</Text>
      <TextInput value={appealMessage} onChangeText={setAppealMessage} editable={!isWorking} multiline maxLength={1000} accessibilityLabel="Appeal" style={[styles.input, styles.multiline]} />
      <Text style={styles.small}>{appealMessage.length}/1000</Text>
      <View style={styles.row}>
        <SellerButton compact label="Send appeal" isLoading={isWorking} disabled={isWorking || appealMessage.trim().length < 10}
          onPress={() => void run({ action: 'appeal', credentialId: appealTarget.id, message: appealMessage.trim() }, 'Appeal sent. An Ourlime administrator will look at it again.').then((ok) => { if (ok) setAppealTarget(null); })} />
        <SellerButton compact variant="secondary" label="Cancel" disabled={isWorking} onPress={() => setAppealTarget(null)} />
      </View>
    </View> : null}
    {isLoading ? <View style={styles.loading} accessibilityLabel="Loading your documents"><ActivityIndicator color={colors.accent} /></View>
      : loadError ? <EHubNotice tone="error" text={loadError} actionLabel="Try again" onAction={() => void load()} />
        : credentials.length === 0 ? <View style={styles.empty}><Text style={styles.muted}>No documents submitted yet.</Text></View>
          : <View style={styles.list}>{credentials.map((credential) => <View key={credential.id} style={styles.listRow}>
            <View style={styles.flex}>
              <Text style={styles.name}>{credential.typeLabel} <Text style={styles.small}>· {credential.issuer} · {credential.referenceNumberMasked}</Text></Text>
              <Text style={styles.small}>{STATUS_LABELS[credential.status]} · submitted {formatDate(credential.submittedAt)}{credential.status === 'approved' && credential.checkExpiresAt ? ` · shown until ${formatDate(credential.checkExpiresAt)}` : ''}</Text>
              {credential.rejectionReason ? <Text style={styles.danger}>Reason: {credential.rejectionReason}</Text> : null}
              {credential.evidenceDeletedAt ? <Text style={styles.small}>The evidence file was deleted on {formatDate(credential.evidenceDeletedAt)} after the retention period. To have this document checked again, submit it with a new file.</Text> : null}
              {credential.appeal ? <Text style={styles.small}>Appeal {credential.appeal.status === 'open' ? 'under review' : credential.appeal.status === 'accepted' ? 'accepted' : 'not accepted'}{credential.appeal.note ? `: ${credential.appeal.note}` : ''}</Text> : null}
            </View>
            <View style={styles.row}>
              {credential.canAppeal ? <SellerButton compact variant="secondary" label="Appeal" disabled={isWorking} onPress={() => { setAppealMessage(''); setAppealTarget(credential); }} /> : null}
              {credential.status !== 'withdrawn' ? <SellerButton compact variant="secondary" label="Withdraw" disabled={isWorking} onPress={() => setWithdrawTarget(credential)} /> : null}
            </View>
          </View>)}</View>}
    <CustomModal visible={withdrawTarget !== null} type="warning" title="Withdraw this document?"
      message="It stops showing on your storefront straight away. You can submit it again later; it will be reviewed again."
      confirmText="Withdraw" cancelText="Keep" isLoading={isWorking}
      onConfirm={() => { if (withdrawTarget) void run({ action: 'withdraw', credentialId: withdrawTarget.id }, 'Withdrawn.').then(() => setWithdrawTarget(null)); }}
      onCancel={() => setWithdrawTarget(null)} onClose={() => { if (!isWorking) setWithdrawTarget(null); }} />
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  muted: { color: colors.mutedText, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  danger: { color: colors.destructiveText, fontSize: 13, lineHeight: 18 },
  name: { color: colors.text, fontSize: 15, fontWeight: '900' },
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control },
  chipSelected: { borderColor: colors.accent, backgroundColor: colors.successSurface },
  chipText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  chipTextSelected: { color: colors.successText },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  loading: { paddingVertical: 20, alignItems: 'center' },
  empty: { padding: 16, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  list: { gap: 8 },
  listRow: { padding: 12, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  appeal: { padding: 14, gap: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control },
});
