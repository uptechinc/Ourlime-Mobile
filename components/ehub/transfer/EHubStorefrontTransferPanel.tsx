import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowRightLeft } from 'lucide-react-native';
import { useRouter, type Href } from 'expo-router';
import CustomModal from '@/components/ui/CustomModal';
import { EHubChip, EHubNotice } from '@/components/ehub/EHubParts';
import { SellerButton, SellerCheckRow, SellerField } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { eHubSellerService } from '@/lib/services/EHubSellerService';
import { getEHubTermsRoute } from '@/lib/services/EHubService';
import {
  EHUB_TRANSFER_EXPIRY_DAYS, type EHubStorefrontTransfer, type EHubTransferOverview, type EHubTransferRequest, type EHubTransferStatus,
} from '@/lib/types/ehubSeller';

type Notice = { tone: 'success' | 'error'; text: string };

const STATUS_LABELS: { [status in EHubTransferStatus]: string } = {
  awaiting_recipient: 'Waiting for the recipient', awaiting_admin: 'Waiting for Ourlime review', completed: 'Completed',
  declined: 'Declined by the recipient', cancelled: 'Cancelled', rejected: 'Not approved by Ourlime', expired: 'Expired',
};

const WHAT_MOVES = `The business moves with every one of its storefronts and listings, and their ratings. The recipient chooses whether they join one of their own businesses or arrive as a new business. Your other businesses stay with you. Managers lose access. Open quotes and upcoming appointments must be finished first. Your business contact email and phone are cleared. Enquiries, quote history, availability and your submitted documents stay with you. The recipient accepts, then an Ourlime administrator approves; it expires after ${EHUB_TRANSFER_EXPIRY_DAYS} days.`;

function readError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toDateString();
}

function useStyles() {
  const { colors } = useAppTheme();
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) };
}

function useTransferOverview(enabled: boolean) {
  const [overview, setOverview] = useState<EHubTransferOverview>({ outgoing: null, incoming: [] });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setOverview(await eHubSellerService.getTransfers());
    } catch (error: unknown) {
      console.error('[useTransferOverview.load] Error:', readError(error, 'Unknown error'));
      setLoadError(readError(error, 'Unable to load business transfers.'));
    } finally {
      setIsLoading(false);
    }
  }, []);
  useEffect(() => { if (enabled) void load(); }, [enabled, load]);
  return { overview, setOverview, isLoading, loadError, load };
}

/** The website's "Transfer your business" panel (EHUB_STOREFRONT_TRANSFER, owner side). Renders nothing while it is off. */
export function EHubStorefrontTransferPanel() {
  const { colors, styles } = useStyles();
  const { features } = useEHubFeatures();
  const enabled = features.storefrontTransfer;
  const { overview, setOverview, isLoading, loadError, load } = useTransferOverview(enabled);
  const [userName, setUserName] = useState('');
  // Which of the owner's businesses to offer when they have several ('' = their primary business).
  const [businessId, setBusinessId] = useState('');
  const [isWorking, setIsWorking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirm, setConfirm] = useState<'start' | 'cancel' | null>(null);
  if (!enabled) return null;
  const outgoing = overview.outgoing;
  const isOpen = outgoing?.status === 'awaiting_recipient' || outgoing?.status === 'awaiting_admin';

  const run = async (request: EHubTransferRequest, success: string): Promise<void> => {
    setIsWorking(true);
    setNotice(null);
    try {
      setOverview(await eHubSellerService.manageTransfer(request));
      setNotice({ tone: 'success', text: success });
      setUserName('');
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'Unable to update the transfer.') });
    } finally {
      setIsWorking(false);
      setConfirm(null);
    }
  };

  return <View style={styles.card}>
    <View style={styles.titleRow}><ArrowRightLeft size={20} color={colors.accentText} /><Text accessibilityRole="header" style={styles.cardTitle}>Transfer your business</Text></View>
    <Text style={styles.muted}>{WHAT_MOVES}</Text>
    {isLoading ? <View style={styles.loading} accessibilityLabel="Loading business transfers"><ActivityIndicator color={colors.accent} /></View>
      : loadError ? <EHubNotice tone="error" text={loadError} actionLabel="Try again" onAction={() => void load()} />
        : isOpen && outgoing ? <View style={styles.pending}>
          <Text style={styles.name}>{STATUS_LABELS[outgoing.status]}</Text>
          <Text style={styles.small}>{outgoing.businessName} to {outgoing.toName}{outgoing.toUserName ? ` (@${outgoing.toUserName})` : ''}{outgoing.targetBusinessName ? `, joining their business ${outgoing.targetBusinessName}` : ''}. Started {formatDate(outgoing.createdAt)}, expires {formatDate(outgoing.expiresAt)}.</Text>
          <SellerButton compact variant="secondary" label="Cancel transfer" disabled={isWorking} onPress={() => setConfirm('cancel')} />
        </View> : <>
          {outgoing ? <Text style={styles.small}>Last transfer to {outgoing.toName}: {STATUS_LABELS[outgoing.status].toLowerCase()}{outgoing.decisionNote ? ` (${outgoing.decisionNote})` : ''}.</Text> : null}
          {(overview.businesses?.length ?? 0) > 1 ? <SellerField label="Business to transfer">
            <View style={styles.row}>{overview.businesses?.map((business) => <EHubChip key={business.id} label={business.name}
              selected={(businessId || overview.businesses?.[0]?.id) === business.id} onPress={() => setBusinessId(business.id)} />)}</View>
          </SellerField> : null}
          <SellerField label="Recipient's Ourlime username" hint="They need an identity-verified account and room for another business or these storefronts.">
            <TextInput value={userName} onChangeText={setUserName} editable={!isWorking} autoCapitalize="none" autoCorrect={false} maxLength={80}
              accessibilityLabel="Recipient's Ourlime username" placeholderTextColor={colors.mutedText} style={styles.input} />
          </SellerField>
          <SellerButton compact label="Start transfer" disabled={isWorking || !userName.trim()} onPress={() => setConfirm('start')} />
        </>}
    {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
    <CustomModal visible={confirm !== null} type={confirm === 'start' ? 'warning' : 'danger'}
      title={confirm === 'start' ? 'Offer your business to this member?' : 'Cancel this transfer?'}
      message={confirm === 'start' ? `${WHAT_MOVES} Nothing changes until an administrator approves.` : 'The transfer ends and nothing changes. You can start a new one later.'}
      confirmText={confirm === 'start' ? 'Send offer' : 'Cancel transfer'} cancelText="Go back" isLoading={isWorking}
      onConfirm={() => {
        if (confirm === 'start') void run({ action: 'start', userName: userName.trim(), ...(businessId ? { businessId } : {}) }, 'Offer sent. The recipient can accept it from their Seller Center.');
        else if (outgoing) void run({ action: 'cancel', transferId: outgoing.id }, 'Transfer cancelled.');
      }}
      onCancel={() => setConfirm(null)} onClose={() => { if (!isWorking) setConfirm(null); }} />
  </View>;
}

/**
 * The recipient's side: business transfers offered to this member. Accepting signs the current seller agreement
 * (and the provider declaration when the business offers services); an administrator approves next. Renders nothing
 * while the flag is off or when there are no offers.
 */
export function EHubIncomingTransfersPanel() {
  const { styles } = useStyles();
  const router = useRouter();
  const { features } = useEHubFeatures();
  const enabled = features.storefrontTransfer;
  const { overview, setOverview, isLoading, loadError } = useTransferOverview(enabled);
  const [accepting, setAccepting] = useState<EHubStorefrontTransfer | null>(null);
  const [declining, setDeclining] = useState<EHubStorefrontTransfer | null>(null);
  const [agreementAccepted, setAgreementAccepted] = useState(false);
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  // Where the storefronts go: 'new' for a business of their own, or one of the recipient's businesses.
  const [destination, setDestination] = useState('new');
  const [isWorking, setIsWorking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  if (!enabled || isLoading || (overview.incoming.length === 0 && !loadError && !notice)) return null;

  const respond = async (transfer: EHubStorefrontTransfer, action: 'accept' | 'decline'): Promise<void> => {
    setIsWorking(true);
    setNotice(null);
    try {
      setOverview(await eHubSellerService.manageTransfer({
        action, transferId: transfer.id,
        ...(action === 'accept' ? { sellerAgreementAccepted: agreementAccepted, providerDeclarationAccepted: declarationAccepted, targetBusinessId: destination === 'new' ? null : destination } : {}),
      }));
      setNotice({ tone: 'success', text: action === 'accept' ? 'Accepted. An Ourlime administrator will review the transfer; you will get a notification.' : 'Transfer declined.' });
      setAccepting(null);
      setDeclining(null);
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'Unable to update the transfer.') });
    } finally {
      setIsWorking(false);
    }
  };

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.label}>Business transfers offered to you</Text>
    {loadError ? <EHubNotice tone="error" text={loadError} /> : null}
    {overview.incoming.map((transfer) => <View key={transfer.id} style={styles.listRow}>
      <Text style={styles.name}>{transfer.businessName}</Text>
      <Text style={styles.small}>From {transfer.fromName} · {transfer.storeNames.join(', ')} · {STATUS_LABELS[transfer.status]} · expires {formatDate(transfer.expiresAt)}</Text>
      {transfer.status === 'awaiting_recipient' && accepting?.id !== transfer.id ? <View style={styles.row}>
        <SellerButton compact label="Review and accept" disabled={isWorking} onPress={() => {
          setAgreementAccepted(false); setDeclarationAccepted(false); setNotice(null);
          setDestination(overview.canAddBusiness === false && overview.businesses?.length ? overview.businesses[0].id : 'new');
          setAccepting(transfer);
        }} />
        <SellerButton compact variant="secondary" label="Decline" disabled={isWorking} onPress={() => setDeclining(transfer)} />
      </View> : null}
      {accepting?.id === transfer.id ? <View style={styles.pending}>
        <Text style={styles.small}>You become the owner of {transfer.businessName}, its storefronts and listings once an Ourlime administrator approves. Its ratings stay with it. Add your own business contact details afterwards.</Text>
        {overview.businesses?.length ? <SellerField label="Where should the storefronts go?" hint="Joining one of your businesses keeps everything under it; a new business keeps its own name and details.">
          <View style={styles.row}>
            {overview.canAddBusiness !== false ? <EHubChip label="A new business of mine" selected={destination === 'new'} onPress={() => setDestination('new')} /> : null}
            {overview.businesses.map((business) => <EHubChip key={business.id} label={`Add to ${business.name}`} selected={destination === business.id} onPress={() => setDestination(business.id)} />)}
          </View>
        </SellerField> : null}
        <SellerCheckRow checked={agreementAccepted} onChange={setAgreementAccepted} accessibilityLabel="I accept the current E-Hub Seller Agreement">
          <Text style={styles.muted}>I accept the current <Text accessibilityRole="link" onPress={() => router.push(getEHubTermsRoute('seller') as Href)} style={styles.link}>E-Hub Seller Agreement</Text>.</Text>
        </SellerCheckRow>
        {transfer.needsProviderDeclaration ? <SellerCheckRow checked={declarationAccepted} onChange={setDeclarationAccepted} accessibilityLabel="I accept the current Provider Declaration">
          <Text style={styles.muted}>This business offers services. I accept the current <Text accessibilityRole="link" onPress={() => router.push(getEHubTermsRoute('provider') as Href)} style={styles.link}>Provider Declaration</Text>.</Text>
        </SellerCheckRow> : null}
        <View style={styles.row}>
          <SellerButton compact label="Accept transfer" isLoading={isWorking} disabled={isWorking || !agreementAccepted || (transfer.needsProviderDeclaration && !declarationAccepted)} onPress={() => void respond(transfer, 'accept')} />
          <SellerButton compact variant="secondary" label="Cancel" disabled={isWorking} onPress={() => setAccepting(null)} />
        </View>
      </View> : null}
    </View>)}
    {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
    <CustomModal visible={declining !== null} type="warning" title="Decline this business?" message="The owner is told and nothing changes."
      confirmText="Decline" cancelText="Go back" isLoading={isWorking}
      onConfirm={() => { if (declining) void respond(declining, 'decline'); }} onCancel={() => setDeclining(null)} onClose={() => { if (!isWorking) setDeclining(null); }} />
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  label: { color: colors.mutedText, fontSize: 12, fontWeight: '900', letterSpacing: 1.4, textTransform: 'uppercase' },
  muted: { color: colors.mutedText, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  name: { color: colors.text, fontSize: 15, fontWeight: '900' },
  link: { color: colors.accentText, fontWeight: '800', textDecorationLine: 'underline' },
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  loading: { paddingVertical: 20, alignItems: 'center' },
  pending: { padding: 12, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.warningSurface },
  listRow: { padding: 12, gap: 6, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
});
