import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Archive, PauseCircle, PlayCircle, RotateCcw } from 'lucide-react-native';
import CustomModal from '@/components/ui/CustomModal';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { EHubOwnerStoreStatus, EHubStore, EHubStoreStatus } from '@/lib/types/ehubSeller';

const STATUS_COPY: { [status in Exclude<EHubStoreStatus, 'active'>]: { title: string; body: string } } = {
  paused: { title: 'This storefront is paused', body: 'It and its products are hidden from E-Hub and cannot take orders or bookings. You can still edit listings.' },
  archived: { title: 'This storefront is archived', body: 'It is hidden from E-Hub and read only. Restore it under Settings to edit or reopen it.' },
  suspended: { title: 'Suspended by Ourlime staff', body: 'This storefront was taken down after a review. Contact support to have it looked at again.' },
};

const CONFIRM_COPY: { [status in EHubOwnerStoreStatus]: { title: string; message: string; confirmText: string } } = {
  paused: { title: 'Pause this storefront?', message: 'It and its products leave E-Hub and cannot take orders or bookings until you resume it. Existing orders and enquiries stay.', confirmText: 'Pause storefront' },
  archived: { title: 'Archive this storefront?', message: 'It leaves E-Hub and becomes read only. Nothing is deleted; restore it any time.', confirmText: 'Archive storefront' },
  active: { title: 'Open this storefront again?', message: 'It and its published products appear in E-Hub again.', confirmText: 'Open storefront' },
};

/** Inside the status panel (already in Settings, next to the Restore button) the archived note drops "under Settings". */
const ARCHIVED_PANEL_BODY = 'It is hidden from E-Hub and read only. Restore it to edit or reopen it.';
/** Managers cannot restore a storefront; only its owner can. */
const ARCHIVED_MANAGER_BODY = 'It is hidden from E-Hub and read only. Only the storefront owner can restore it.';

/** A notice above the Seller Center sections while the selected storefront is not open to buyers. */
export function EHubStoreStatusBanner({ status, isManager = false }: { status: EHubStoreStatus; isManager?: boolean }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (status === 'active') return null;
  const copy = STATUS_COPY[status];
  const body = status === 'archived' && isManager ? ARCHIVED_MANAGER_BODY : copy.body;
  return <View accessibilityRole="summary" style={[styles.banner, status === 'suspended' ? styles.bannerDanger : null]}>
    <Text style={[styles.bannerTitle, status === 'suspended' ? styles.dangerText : null]}>{copy.title}</Text>
    <Text style={[styles.bannerText, status === 'suspended' ? styles.dangerText : null]}>{body}</Text>
  </View>;
}

type PanelProps = { store: EHubStore; isWorking: boolean; onChange: (status: EHubOwnerStoreStatus) => Promise<boolean> };

/** Owner settings: pause, resume, archive or restore the storefront. A suspended storefront only shows why. */
export function EHubStoreStatusPanel({ store, isWorking, onChange }: PanelProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [pending, setPending] = useState<EHubOwnerStoreStatus | null>(null);
  const confirm = pending ? CONFIRM_COPY[pending] : null;
  const status = store.status;

  return <View style={styles.card}>
    <Text style={styles.cardTitle}>Storefront status</Text>
    <Text style={styles.muted}>{status === 'active' ? 'Open: buyers can find this storefront and its published products.'
      : status === 'archived' ? `${STATUS_COPY.archived.title}. ${ARCHIVED_PANEL_BODY}` : `${STATUS_COPY[status].title}. ${STATUS_COPY[status].body}`}</Text>
    {status !== 'suspended' ? <View style={styles.buttonRow}>
      {status === 'active' ? <SellerButton label="Pause" variant="secondary" icon={<PauseCircle size={17} color={colors.text} />} disabled={isWorking} onPress={() => setPending('paused')} /> : null}
      {status === 'paused' ? <SellerButton label="Resume" icon={<PlayCircle size={17} color="#ffffff" />} disabled={isWorking} onPress={() => setPending('active')} /> : null}
      {status === 'archived' ? <SellerButton label="Restore" icon={<RotateCcw size={17} color="#ffffff" />} disabled={isWorking} onPress={() => setPending('active')} /> : null}
      {status !== 'archived' ? <SellerButton label="Archive" variant="danger" icon={<Archive size={17} color={colors.destructiveText} />} disabled={isWorking} onPress={() => setPending('archived')} /> : null}
    </View> : null}
    <CustomModal visible={confirm !== null} type={pending === 'archived' ? 'warning' : 'info'} title={confirm?.title ?? ''} message={confirm?.message ?? ''} confirmText={confirm?.confirmText} cancelText="Cancel"
      isLoading={isWorking} onConfirm={() => { if (pending) void onChange(pending).then(() => setPending(null)); }} onCancel={() => setPending(null)} onClose={() => { if (!isWorking) setPending(null); }} />
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  banner: { padding: 14, gap: 4, borderRadius: 16, backgroundColor: colors.warningSurface },
  bannerDanger: { backgroundColor: colors.destructiveSurface },
  bannerTitle: { color: colors.warningText, fontSize: 14, fontWeight: '900' },
  bannerText: { color: colors.warningText, fontSize: 13, lineHeight: 19 },
  dangerText: { color: colors.destructiveText },
  card: { padding: 18, gap: 12, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTitle: { color: colors.text, fontSize: 18, fontWeight: '900' },
  muted: { color: colors.mutedText, fontSize: 14, lineHeight: 20 },
  buttonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
