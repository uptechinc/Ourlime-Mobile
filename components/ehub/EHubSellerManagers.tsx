import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, Eye, Inbox, Package, Store, UserPlus, Users } from 'lucide-react-native';
import { useRouter, type Href } from 'expo-router';
import CachedImage from '@/components/ui/CachedImage';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { eHubSellerService } from '@/lib/services/EHubSellerService';
import { EHubError, getEHubTermsRoute } from '@/lib/services/EHubService';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import {
  EHUB_MAX_MANAGERS_PER_STORE, EHUB_STORE_MANAGER_OPTIONAL_PERMISSIONS,
  type EHubManagedEnquiry, type EHubManagedStore, type EHubStore, type EHubStoreManager, type EHubStoreManagerPermission,
} from '@/lib/types/ehubSeller';
import { EHubChip, EHubNotice } from '@/components/ehub/EHubParts';
import { EHUB_STORE_MEMBER_ROLES, EHUB_STORE_ROLE_LABELS, canEHubStoreRole, readEHubStoreMemberRole, type EHubStoreMemberRole } from '@/lib/utils/ehubStoreRoles';
import { SellerButton, SellerCheckRow, SellerField, SellerToggleRow } from '@/components/ehub/EHubSellerFormParts';

type Notice = { tone: 'success' | 'error'; text: string };

const MANAGER_SCOPE = "Managers can create, edit, publish and hide this storefront's products and keep their own product drafts. They cannot change the storefront, its policies or agreements, delete products, or add or remove managers.";
/** Delegation policy v2 (EHUB_MANAGER_POLICY_V2). */
const MANAGER_SCOPE_V2 = "Managers can create, edit, publish and hide this storefront's products and keep their own product drafts, after accepting the seller agreement themselves. You can also let one delete products or read (not answer) enquiries. They cannot change the storefront, its policies or agreements, or add or remove managers.";
/** What each member role may do (lib/utils/ehubStoreRoles.ts; the server enforces it). */
const ROLE_SCOPES: { [role in EHubStoreMemberRole]: string } = {
  manager: 'Managers create, edit, publish and hide products.',
  staff: 'Staff create and edit unpublished products; a manager or you publish them.',
};
const PERMISSION_LABELS: { [permission in EHubStoreManagerPermission]: { label: string; description: string } } = {
  'listing.publish': { label: 'Work on products', description: 'Create, edit, publish and hide products.' },
  'listing.delete': { label: 'Delete products', description: 'Permanently delete this storefront\'s products.' },
  'enquiry.read': { label: 'Read enquiries', description: 'Read enquiries without contact details. Only you reply.' },
};

function readError(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getTime() === 0 ? '' : date.toDateString();
}

function useStyles() {
  const { colors } = useAppTheme();
  return { colors, styles: useMemo(() => createStyles(colors), [colors]) };
}

/**
 * The website's Storefront managers panel: the owner invites an existing member by their Ourlime username, cancels
 * an invitation, or removes a manager (access ends at once). The server checks ownership, limits and eligibility.
 */
/** The seller-agreement step a manager completes under delegation policy v2 (accepting an invitation, or later). */
function ManagerAgreementStep({ storeName, isWorking, error, onAccept, onCancel }: { storeName: string; isWorking: boolean; error: string | null; onAccept: () => void; onCancel: () => void }) {
  const { styles } = useStyles();
  const router = useRouter();
  const [accepted, setAccepted] = useState(false);
  return <View style={styles.agreementCard}>
    <Text accessibilityRole="header" style={styles.name}>Accept the seller agreement</Text>
    <Text style={styles.small}>Managers of {storeName} follow the same seller agreement as its owner. Accept it yourself to work on this storefront.</Text>
    <SellerCheckRow checked={accepted} onChange={setAccepted} accessibilityLabel="I accept the current E-Hub Seller Agreement">
      <Text style={styles.muted}>I accept the current <Text accessibilityRole="link" onPress={() => router.push(getEHubTermsRoute('seller') as Href)} style={styles.link}>E-Hub Seller Agreement</Text>.</Text>
    </SellerCheckRow>
    {error ? <EHubNotice tone="error" text={error} /> : null}
    <View style={styles.row}>
      <SellerButton compact label="Accept and continue" isLoading={isWorking} disabled={isWorking || !accepted} onPress={onAccept} />
      <SellerButton compact variant="secondary" label="Cancel" disabled={isWorking} onPress={onCancel} />
    </View>
  </View>;
}

export function EHubStoreManagersPanel({ storeId }: { storeId: string }) {
  const { colors, styles } = useStyles();
  const { features } = useEHubFeatures();
  const policyV2 = features.managerPolicyV2;
  const [managers, setManagers] = useState<EHubStoreManager[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [userName, setUserName] = useState('');
  const [inviteRole, setInviteRole] = useState<EHubStoreMemberRole>('manager');
  const [isWorking, setIsWorking] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [removeTarget, setRemoveTarget] = useState<EHubStoreManager | null>(null);
  // A website without the managers route (older than this app) answers 404: hide the panel instead of an error.
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setManagers(await eHubSellerService.listStoreManagers(storeId));
      setUnavailable(false);
    } catch (error: unknown) {
      if (error instanceof EHubError && error.status === 404) {
        setUnavailable(true);
        return;
      }
      console.error('[EHubStoreManagersPanel.load] Error:', readError(error, 'Unknown error'));
      setLoadError(readError(error, 'Unable to load storefront managers.'));
    } finally {
      setIsLoading(false);
    }
  }, [storeId]);

  useEffect(() => { void load(); }, [load]);

  const isFull = managers.length >= EHUB_MAX_MANAGERS_PER_STORE;

  const handleInvite = async (): Promise<void> => {
    if (!userName.trim() || isWorking) return;
    setIsWorking(true);
    setNotice(null);
    try {
      const result = await eHubSellerService.manageStoreManagers({ action: 'invite', storeId, userName: userName.trim(), role: inviteRole });
      setManagers(result.managers);
      setUserName('');
      setNotice({ tone: 'success', text: `Invitation sent as ${EHUB_STORE_ROLE_LABELS[inviteRole].toLowerCase()}. They can accept it from their Seller Center.` });
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'Unable to send the invitation.') });
    } finally {
      setIsWorking(false);
    }
  };

  const handleTogglePermission = async (manager: EHubStoreManager, permission: EHubStoreManagerPermission, granted: boolean): Promise<void> => {
    setIsWorking(true);
    setNotice(null);
    const permissions = manager.permissions.filter((current) => current !== permission).concat(granted ? [permission] : []);
    try {
      const result = await eHubSellerService.manageStoreManagers({ action: 'set_permissions', storeId, managerId: manager.managerId, permissions });
      setManagers(result.managers);
      setNotice({ tone: 'success', text: `${manager.displayName} ${granted ? 'can now' : 'can no longer'} ${PERMISSION_LABELS[permission].label.toLowerCase()}.` });
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, "Unable to change this manager's permissions.") });
    } finally {
      setIsWorking(false);
    }
  };

  const handleChangeRole = async (manager: EHubStoreManager, role: EHubStoreMemberRole): Promise<void> => {
    if (isWorking || readEHubStoreMemberRole(manager.role) === role) return;
    setIsWorking(true);
    setNotice(null);
    try {
      const result = await eHubSellerService.manageStoreManagers({ action: 'set_role', storeId, managerId: manager.managerId, role });
      setManagers(result.managers);
      setNotice({ tone: 'success', text: `${manager.displayName} is now ${EHUB_STORE_ROLE_LABELS[role].toLowerCase()}.` });
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, "Unable to change this member's role.") });
    } finally {
      setIsWorking(false);
    }
  };

  const handleRemove = async (): Promise<void> => {
    if (!removeTarget) return;
    setIsWorking(true);
    setNotice(null);
    try {
      const result = await eHubSellerService.manageStoreManagers({ action: 'revoke', storeId, managerId: removeTarget.managerId });
      setManagers(result.managers);
      setNotice({ tone: 'success', text: removeTarget.status === 'active' ? `${removeTarget.displayName} no longer manages this storefront.` : 'Invitation cancelled.' });
      setRemoveTarget(null);
    } catch (error: unknown) {
      setNotice({ tone: 'error', text: readError(error, 'Unable to remove this manager.') });
    } finally {
      setIsWorking(false);
    }
  };

  const isActiveTarget = removeTarget?.status === 'active';
  if (unavailable) return null;
  return <View style={styles.card}>
    <View style={styles.titleRow}>
      <Users size={20} color={colors.accentText} />
      <Text accessibilityRole="header" style={styles.cardTitle}>Storefront managers</Text>
    </View>
    <Text style={styles.muted}>{policyV2 ? MANAGER_SCOPE_V2 : MANAGER_SCOPE}</Text>
    <SellerField label="Ourlime username" hint="The member must already have an Ourlime account.">
      <TextInput value={userName} onChangeText={setUserName} editable={!isWorking && !isFull} autoCapitalize="none" autoCorrect={false} maxLength={80}
        placeholder="e.g. kai.creates" placeholderTextColor={colors.mutedText} accessibilityLabel="Ourlime username" returnKeyType="send"
        onSubmitEditing={() => void handleInvite()} style={styles.input} />
    </SellerField>
    <SellerField label="Role" hint={ROLE_SCOPES[inviteRole]}>
      <View style={styles.row}>{EHUB_STORE_MEMBER_ROLES.map((role) => <EHubChip key={role} label={EHUB_STORE_ROLE_LABELS[role]} selected={inviteRole === role} onPress={() => setInviteRole(role)} />)}</View>
    </SellerField>
    <View style={styles.row}>
      <SellerButton compact label={inviteRole === 'staff' ? 'Invite staff' : 'Invite manager'} icon={<UserPlus size={16} color="#ffffff" />} isLoading={isWorking && !removeTarget} disabled={isWorking || isFull || !userName.trim()} onPress={() => void handleInvite()} />
    </View>
    {isFull ? <Text style={styles.small}>A storefront can have up to {EHUB_MAX_MANAGERS_PER_STORE} managers and invitations.</Text> : null}
    {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
    {isLoading ? <View style={styles.loading} accessibilityLabel="Loading storefront managers"><ActivityIndicator color={colors.accent} /></View>
      : loadError ? <EHubNotice tone="error" text={loadError} actionLabel="Try again" onAction={() => void load()} />
        : managers.length === 0 ? <View style={styles.empty}><Text style={styles.muted}>No managers yet. Invite someone you trust to help with your products.</Text></View>
          : <View style={styles.list}>{managers.map((manager) => <View key={manager.managerId} style={styles.listRow}>
            <View style={styles.flex}>
              <Text style={styles.name}>{manager.displayName}{manager.userName ? <Text style={styles.small}>  @{manager.userName}</Text> : null}</Text>
              <Text style={styles.small}>{manager.status === 'active' && manager.acceptedAt ? `Manager since ${formatDate(manager.acceptedAt)}` : `Invited ${formatDate(manager.invitedAt)}, waiting for a reply`}{policyV2 && manager.status === 'active' && manager.agreementAccepted === false ? ' · has not accepted the seller agreement yet' : ''}</Text>
            </View>
            <Text style={[styles.badge, manager.status === 'active' ? styles.badgeActive : styles.badgeInvited]}>{manager.status === 'active' ? EHUB_STORE_ROLE_LABELS[readEHubStoreMemberRole(manager.role)] : `Invited as ${EHUB_STORE_ROLE_LABELS[readEHubStoreMemberRole(manager.role)].toLowerCase()}`}</Text>
            <SellerButton compact variant="secondary" label={manager.status === 'active' ? 'Remove' : 'Cancel'} disabled={isWorking} onPress={() => setRemoveTarget(manager)} />
            <View style={[styles.row, styles.permissions]} accessibilityLabel={`Role for ${manager.displayName}`}>{EHUB_STORE_MEMBER_ROLES.map((role) => <EHubChip key={role} label={EHUB_STORE_ROLE_LABELS[role]}
              selected={readEHubStoreMemberRole(manager.role) === role} onPress={() => void handleChangeRole(manager, role)} />)}</View>
            {policyV2 ? <View style={styles.permissions}>{EHUB_STORE_MANAGER_OPTIONAL_PERMISSIONS.filter((permission) => canEHubStoreRole(readEHubStoreMemberRole(manager.role), permission, [permission])).map((permission) => <SellerToggleRow key={permission}
              label={PERMISSION_LABELS[permission].label} description={PERMISSION_LABELS[permission].description} value={manager.permissions.includes(permission)}
              onChange={(granted) => { if (!isWorking) void handleTogglePermission(manager, permission, granted); }} />)}</View> : null}
          </View>)}</View>}
    <CustomModal visible={removeTarget !== null} type={isActiveTarget ? 'danger' : 'warning'}
      title={isActiveTarget ? 'Remove this manager?' : 'Cancel this invitation?'}
      message={isActiveTarget ? `${removeTarget?.displayName ?? 'This manager'} will lose access to this storefront straight away. Products they created stay in your catalog.` : 'The invitation will be withdrawn. You can invite them again later.'}
      confirmText={isActiveTarget ? 'Remove manager' : 'Cancel invitation'} cancelText="Keep" isLoading={isWorking}
      onConfirm={() => void handleRemove()} onCancel={() => setRemoveTarget(null)} onClose={() => { if (!isWorking) setRemoveTarget(null); }} />
  </View>;
}

type ManagedStoresProps = {
  managedStores: EHubManagedStore[];
  selectedStoreId: string | null;
  onOpen: (storeId: string) => void;
  /** Called with the updated list; leftStoreId is set when the member left a storefront. */
  onChanged: (managedStores: EHubManagedStore[], leftStoreId: string | null) => void;
};

/** Storefronts other owners asked this member to help with: accept or decline, open in manager mode, or leave. */
export function EHubManagedStoresPanel({ managedStores, selectedStoreId, onOpen, onChanged }: ManagedStoresProps) {
  const { colors, styles } = useStyles();
  const { features } = useEHubFeatures();
  const policyV2 = features.managerPolicyV2;
  const [workingStoreId, setWorkingStoreId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [leaveTarget, setLeaveTarget] = useState<EHubManagedStore | null>(null);
  const [agreementTarget, setAgreementTarget] = useState<{ store: EHubManagedStore; action: 'accept' | 'accept_agreement' } | null>(null);
  const [agreementError, setAgreementError] = useState<string | null>(null);
  if (managedStores.length === 0) return null;

  const respond = async (store: EHubManagedStore, action: 'accept' | 'decline' | 'leave' | 'accept_agreement'): Promise<void> => {
    setWorkingStoreId(store.storeId);
    setNotice(null);
    setAgreementError(null);
    try {
      const signs = policyV2 && (action === 'accept' || action === 'accept_agreement');
      const result = await eHubSellerService.manageStoreManagers({ action, storeId: store.storeId, ...(signs ? { sellerAgreementAccepted: true } : {}) });
      setNotice({ tone: 'success', text: action === 'accept' ? `You now manage ${store.storeName}. Open it to work on its products.` : action === 'accept_agreement' ? `Agreement accepted. You can work on ${store.storeName} again.` : action === 'decline' ? 'Invitation declined.' : `You no longer manage ${store.storeName}.` });
      setLeaveTarget(null);
      setAgreementTarget(null);
      onChanged(result.managedStores, action === 'leave' ? store.storeId : null);
    } catch (error: unknown) {
      if (agreementTarget) setAgreementError(readError(error, 'Unable to accept the agreement.'));
      else setNotice({ tone: 'error', text: readError(error, 'Unable to update this storefront.') });
    } finally {
      setWorkingStoreId(null);
    }
  };

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.label}>Storefronts I manage</Text>
    <Text style={styles.small}>Storefronts other owners asked you to help with. You work on their products; the owner keeps everything else.</Text>
    <View style={styles.list}>{managedStores.map((store) => {
      const isOpen = selectedStoreId === store.storeId;
      const isBusy = workingStoreId === store.storeId;
      return <View key={store.storeId} style={[styles.listRow, isOpen ? styles.listRowOpen : null]}>
        <View style={styles.logo}>{store.logoUrl ? <CachedImage uri={store.logoUrl} style={styles.fill} accessibilityLabel="" /> : <Store size={18} color={colors.mutedText} />}</View>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={styles.name}>{store.storeName}</Text>
          <Text style={styles.small}>{store.status === 'invited' ? `${store.ownerName} invited you to ${readEHubStoreMemberRole(store.role) === 'staff' ? 'work on its products as staff' : 'manage its products'}` : `Owned by ${store.ownerName} · ${EHUB_STORE_ROLE_LABELS[readEHubStoreMemberRole(store.role)]}`}</Text>
        </View>
        <View style={styles.row}>
          {store.status === 'invited' ? <>
            <SellerButton compact label="Accept" isLoading={isBusy} disabled={isBusy} onPress={() => { if (policyV2) { setAgreementError(null); setAgreementTarget({ store, action: 'accept' }); } else void respond(store, 'accept'); }} />
            <SellerButton compact variant="secondary" label="Decline" disabled={isBusy} onPress={() => void respond(store, 'decline')} />
          </> : <>
            {policyV2 && store.agreementAccepted === false ? <SellerButton compact label="Accept agreement" disabled={isBusy} onPress={() => { setAgreementError(null); setAgreementTarget({ store, action: 'accept_agreement' }); }} /> : null}
            {!isOpen ? <SellerButton compact label="Open" disabled={isBusy} onPress={() => onOpen(store.storeId)} /> : null}
            <SellerButton compact variant="secondary" label="Leave" disabled={isBusy} onPress={() => setLeaveTarget(store)} />
          </>}
        </View>
      </View>;
    })}</View>
    {agreementTarget ? <ManagerAgreementStep key={`${agreementTarget.store.storeId}_${agreementTarget.action}`} storeName={agreementTarget.store.storeName} isWorking={workingStoreId !== null} error={agreementError}
      onAccept={() => void respond(agreementTarget.store, agreementTarget.action)} onCancel={() => setAgreementTarget(null)} /> : null}
    {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
    <CustomModal visible={leaveTarget !== null} type="warning" title="Stop managing this storefront?"
      message={`You will lose access to ${leaveTarget?.storeName ?? 'this storefront'} straight away. The owner can invite you again.`}
      confirmText="Leave storefront" cancelText="Stay" isLoading={workingStoreId !== null}
      onConfirm={() => { if (leaveTarget) void respond(leaveTarget, 'leave'); }} onCancel={() => setLeaveTarget(null)} onClose={() => { if (!workingStoreId) setLeaveTarget(null); }} />
  </View>;
}

type ManagerOverviewProps = {
  store: EHubStore;
  publishedCount: number;
  draftCount: number;
  isWorking: boolean;
  onManageProducts: () => void;
  onViewStorefront: () => void;
  onBackToOwnSellerCenter: () => void;
  /** Delegation policy v2 extras: the manager's permissions and whether they must accept the agreement first. */
  permissions?: EHubStoreManagerPermission[];
  agreementRequired?: boolean;
  onAgreementAccepted?: () => void;
  /** The member's role in this storefront (older servers send none: manager). */
  role?: EHubStoreMemberRole;
};

/** Seller Center's overview while a member works on someone else's storefront. */
export function EHubManagerOverview({ store, publishedCount, draftCount, isWorking, onManageProducts, onViewStorefront, onBackToOwnSellerCenter, permissions = [], agreementRequired = false, onAgreementAccepted, role = 'manager' }: ManagerOverviewProps) {
  const { colors, styles } = useStyles();
  const [isAgreementOpen, setIsAgreementOpen] = useState(false);
  const [isSigning, setIsSigning] = useState(false);
  const [agreementError, setAgreementError] = useState<string | null>(null);
  const acceptAgreement = async (): Promise<void> => {
    setIsSigning(true);
    setAgreementError(null);
    try {
      await eHubSellerService.manageStoreManagers({ action: 'accept_agreement', storeId: store.id, sellerAgreementAccepted: true });
      setIsAgreementOpen(false);
      onAgreementAccepted?.();
    } catch (error: unknown) {
      setAgreementError(readError(error, 'Unable to accept the agreement.'));
    } finally {
      setIsSigning(false);
    }
  };
  return <View style={styles.section}>
    <Text style={styles.eyebrow}>{role === 'staff' ? 'Staff for its owner' : 'Managing for its owner'}</Text>
    <Text accessibilityRole="header" style={styles.pageTitle}>{store.storeName}</Text>
    <Text style={styles.muted}>{role === 'staff' ? 'You can create and edit this storefront\'s unpublished products; a manager or the owner publishes them' : 'You can create, edit, publish and hide this storefront\'s products'}{permissions.includes('listing.delete') ? ', and delete them' : ''}. Its owner manages the storefront details, policies, agreements, {permissions.includes('enquiry.read') ? 'replies to enquiries' : 'enquiries'} and managers.</Text>
    {agreementRequired ? (isAgreementOpen
      ? <ManagerAgreementStep storeName={store.storeName} isWorking={isSigning} error={agreementError} onAccept={() => void acceptAgreement()} onCancel={() => setIsAgreementOpen(false)} />
      : <EHubNotice tone="warning" text="Managers now accept the E-Hub Seller Agreement themselves before working on a storefront." actionLabel="Review and accept" onAction={() => setIsAgreementOpen(true)} />) : null}
    <View style={styles.metrics}>
      <View style={styles.metric}><Text style={styles.metricValue}>{publishedCount}</Text><Text style={styles.small}>Published products</Text></View>
      <View style={styles.metric}><Text style={styles.metricValue}>{draftCount}</Text><Text style={styles.small}>Your drafts here</Text></View>
    </View>
    <View style={styles.row}>
      <SellerButton compact label="Manage products" icon={<Package size={16} color="#ffffff" />} onPress={onManageProducts} />
      <SellerButton compact variant="secondary" label="View public storefront" icon={<Eye size={16} color={colors.text} />} onPress={onViewStorefront} />
      <SellerButton compact variant="secondary" label="Back to my Seller Center" icon={<ArrowLeft size={16} color={colors.text} />} disabled={isWorking} onPress={onBackToOwnSellerCenter} />
    </View>
    {permissions.includes('enquiry.read') && !agreementRequired ? <EHubManagerEnquiries storeId={store.id} /> : null}
  </View>;
}

/** Delegation policy v2, enquiry.read: the storefront's enquiries, read only (replies stay with the owner). */
function EHubManagerEnquiries({ storeId }: { storeId: string }) {
  const { colors, styles } = useStyles();
  const [enquiries, setEnquiries] = useState<EHubManagedEnquiry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const load = useCallback(async (): Promise<void> => {
    setIsLoading(true);
    setLoadError(null);
    try {
      setEnquiries(await eHubSellerService.listManagedStoreEnquiries(storeId));
    } catch (error: unknown) {
      console.error('[EHubManagerEnquiries.load] Error:', readError(error, 'Unknown error'));
      setLoadError(readError(error, 'Unable to load enquiries.'));
    } finally {
      setIsLoading(false);
    }
  }, [storeId]);
  useEffect(() => { void load(); }, [load]);
  return <View style={styles.card}>
    <View style={styles.titleRow}><Inbox size={18} color={colors.accentText} /><Text accessibilityRole="header" style={styles.name}>Enquiries (read only)</Text></View>
    <Text style={styles.small}>The owner replies to enquiries. Contact details are not shown to managers.</Text>
    {isLoading ? <View style={styles.loading} accessibilityLabel="Loading enquiries"><ActivityIndicator color={colors.accent} /></View>
      : loadError ? <EHubNotice tone="error" text={loadError} actionLabel="Try again" onAction={() => void load()} />
        : enquiries.length === 0 ? <Text style={styles.muted}>No enquiries yet.</Text>
          : <View style={styles.list}>{enquiries.map((enquiry) => <View key={enquiry.id} style={styles.enquiry}>
            <Text style={styles.name}>{enquiry.senderName} <Text style={styles.small}>· {formatDate(enquiry.createdAt)} · {enquiry.repliedAt ? 'replied' : enquiry.status}</Text></Text>
            <Text style={styles.muted}>{enquiry.message}</Text>
          </View>)}</View>}
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  fill: { width: '100%', height: '100%' },
  section: { gap: 12 },
  card: { padding: 16, gap: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  label: { color: colors.mutedText, fontSize: 12, fontWeight: '900', letterSpacing: 1.4, textTransform: 'uppercase' },
  eyebrow: { color: colors.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.6, textTransform: 'uppercase' },
  pageTitle: { color: colors.text, fontSize: 27, fontWeight: '900' },
  muted: { color: colors.mutedText, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  loading: { paddingVertical: 20, alignItems: 'center' },
  empty: { padding: 16, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  list: { gap: 8 },
  listRow: { padding: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  listRowOpen: { borderColor: colors.accent, backgroundColor: colors.successSurface },
  logo: { width: 38, height: 38, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.control },
  name: { color: colors.text, fontSize: 15, fontWeight: '900' },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: 'hidden', fontSize: 11, fontWeight: '800' },
  badgeActive: { backgroundColor: colors.successSurface, color: colors.successText },
  badgeInvited: { backgroundColor: colors.warningSurface, color: colors.warningText },
  metrics: { flexDirection: 'row', gap: 10 },
  metric: { flex: 1, padding: 16, gap: 4, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  metricValue: { color: colors.text, fontSize: 22, fontWeight: '900' },
  permissions: { width: '100%', gap: 6 },
  agreementCard: { padding: 14, gap: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.warningText, backgroundColor: colors.warningSurface },
  link: { color: colors.accentText, fontWeight: '800', textDecorationLine: 'underline' },
  enquiry: { paddingVertical: 8, gap: 4, borderBottomWidth: 1, borderBottomColor: colors.border },
});
