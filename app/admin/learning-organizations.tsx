import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import AdminScreen from '@/components/admin/AdminScreen';
import AdminToolbar from '@/components/admin/AdminToolbar';
import AdminListRow from '@/components/admin/AdminListRow';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminButton from '@/components/admin/AdminButton';
import AdminState from '@/components/admin/AdminState';
import { AdminReasonField } from '@/components/admin/AdminReviewCard';
import { readSingleFilter } from '@/components/ui/FilterSheet';
import { DEFAULT_LEARNING_ORGANIZATION_SORT, LEARNING_ORGANIZATION_SORT_OPTIONS, sortLearningOrganizations, type LearningOrganizationSort } from '@/lib/helpers/adminLearningOrganizationSort';
import { learningCollaborationService } from '@/lib/services/LearningCollaborationService';
import { useLearningFeatures } from '@/lib/services/LearningFeatureService';
import type { LearningOrganization } from '@/lib/types/learningCollaboration';
import { space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type OrganizationAction = 'create' | 'verify' | 'status' | 'invite';

export default function AdminLearningOrganizationsRoute() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { organizations: enabled } = useLearningFeatures();
  const [organizations, setOrganizations] = useState<LearningOrganization[]>([]);
  const [selected, setSelected] = useState<LearningOrganization | null>(null);
  const [action, setAction] = useState<OrganizationAction | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [verification, setVerification] = useState('all');
  const [sort, setSort] = useState<LearningOrganizationSort>(DEFAULT_LEARNING_ORGANIZATION_SORT);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    try {
      setOrganizations((await learningCollaborationService.listOrganizations()).organizations);
    } catch (failure: unknown) {
      setError(failure instanceof Error ? failure.message : 'Learning organizations could not be loaded.');
    } finally { setLoading(false); }
  }, [enabled]);

  useEffect(() => { void load(); }, [load]);

  const visible = sortLearningOrganizations(organizations.filter(organization =>
    `${organization.name} ${organization.id}`.toLowerCase().includes(search.trim().toLowerCase())
    && (status === 'all' || organization.status === status)
    && (verification === 'all' || organization.verified === (verification === 'verified'))), sort);

  const handleStartAction = (nextAction: OrganizationAction) => {
    setAction(nextAction);
    setName('');
    setSlug('');
    setReason('');
  };

  const validSlug = /^[a-z0-9][a-z0-9-]{2,59}$/.test(slug.trim().toLowerCase());
  const canSubmit = action === 'create' ? validSlug && name.trim().length >= 2
    : action === 'invite' ? Boolean(selected && name.trim()) : Boolean(selected && reason.trim());

  const handleConfirm = async () => {
    if (!enabled || !action || !canSubmit || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (action === 'create') await learningCollaborationService.createOrganization(slug.trim().toLowerCase(), name.trim());
      else if (selected && action === 'invite') await learningCollaborationService.inviteMember(selected.id, name.trim().replace(/^@/, ''), 'org_admin');
      else if (selected) await learningCollaborationService.setOrganizationStatus(selected.id, action === 'verify' ? { verified: !selected.verified } : { status: selected.status === 'active' ? 'suspended' : 'active' }, reason.trim());
      setAction(null);
      setSelected(null);
      toast.success(action === 'invite' ? 'Invitation sent' : 'Organization saved');
      await load();
    } catch (failure: unknown) {
      toast.error(failure instanceof Error ? failure.message : 'The organization could not be updated.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const title = action === 'create' ? 'Create organization' : action === 'invite' ? 'Invite organization administrator' : action === 'verify' ? (selected?.verified ? 'Remove verification' : 'Verify organization') : action === 'status' ? (selected?.status === 'active' ? 'Suspend organization' : 'Reactivate organization') : selected?.name || 'Learning organization';

  return <AdminScreen title="Learning organizations" subtitle="Verification, access and administrators" onRefresh={load} refreshing={loading}
    state={!enabled ? { kind: 'empty', title: 'Learning organizations are currently disabled' } : loading ? { kind: 'loading', variant: 'list' } : error ? { kind: 'error', message: error } : { kind: 'ready' }}
    primaryAction={enabled ? { key: 'create', label: 'Create', icon: 'plus', onPress: () => { setSelected(null); handleStartAction('create'); } } : undefined}
    toolbar={enabled ? <AdminToolbar search={{ value: search, placeholder: 'Search organizations', onChange: setSearch }}
      filters={{ title: 'Filter organizations', groups: [
        { key: 'status', label: 'Status', value: status, defaultValue: 'all', options: [{ value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }] },
        { key: 'verification', label: 'Verification', value: verification, defaultValue: 'all', options: [{ value: 'all', label: 'All' }, { value: 'verified', label: 'Verified' }, { value: 'unverified', label: 'Unverified' }] },
        { key: 'sort', label: 'Sort by', value: sort, defaultValue: DEFAULT_LEARNING_ORGANIZATION_SORT, options: LEARNING_ORGANIZATION_SORT_OPTIONS },
      ], onApply: values => { setStatus(readSingleFilter(values, 'status') || 'all'); setVerification(readSingleFilter(values, 'verification') || 'all'); setSort(LEARNING_ORGANIZATION_SORT_OPTIONS.find(option => option.value === readSingleFilter(values, 'sort'))?.value ?? DEFAULT_LEARNING_ORGANIZATION_SORT); } }} resultSummary={`${visible.length} organizations`} /> : undefined}>
    <View style={{ gap: space.sm }}>
      {visible.map(organization => <AdminListRow key={organization.id} title={organization.name} subtitle={`${organization.id} · ${organization.courseCount} courses`}
        leading={{ kind: 'icon', name: 'book-open' }} status={{ label: organization.status === 'suspended' ? 'Suspended' : organization.verified ? 'Verified' : 'Unverified', tone: organization.status === 'suspended' ? 'danger' : organization.verified ? 'positive' : 'pending' }}
        onPress={() => { setSelected(organization); setAction(null); }} />)}
      {!visible.length ? <AdminState kind="empty" title="No matching organizations" /> : null}
    </View>
    <AdminDialog visible={Boolean(selected || action)} title={title} tone={action === 'status' && selected?.status === 'active' ? 'danger' : 'pending'}
      busy={busy} confirmLabel={action ? title : undefined} confirmDisabled={!canSubmit} onConfirm={action ? () => void handleConfirm() : undefined}
      onClose={() => { if (!busy) { setSelected(null); setAction(null); } }}>
      <View style={{ gap: space.md }}>
        {selected && <Text style={[type.body, { color: colors.text }]}>{selected.name} · {selected.status} · {selected.verified ? 'Verified' : 'Unverified'}</Text>}
        {!action && selected ? <>
          <AdminButton label={selected.verified ? 'Remove verification' : 'Verify'} tone="positive" onPress={() => handleStartAction('verify')} />
          <AdminButton label={selected.status === 'active' ? 'Suspend' : 'Reactivate'} tone="pending" onPress={() => handleStartAction('status')} />
          <AdminButton label="Invite administrator" onPress={() => handleStartAction('invite')} />
          <AdminButton label="Members and courses" onPress={() => { setSelected(null); router.push({ pathname: '/eLearning/organizations', params: { id: selected.id } }); }} />
        </> : action === 'create' ? <>
          <AdminReasonField label="Organization name" value={name} onChangeText={setName} minHeight={44} editable={!busy} />
          <AdminReasonField label="Organization ID (3–60 letters, digits and hyphens)" value={slug} onChangeText={setSlug} minHeight={44} maxLength={60} editable={!busy} />
          <Text style={[type.body, { color: colors.mutedText }]}>The organization ID is permanent. New organizations are unverified.</Text>
        </> : action === 'invite' ? <AdminReasonField label="Username" value={name} onChangeText={setName} editable={!busy} maxLength={50} minHeight={44} />
          : <AdminReasonField label="Reason for change" value={reason} onChangeText={setReason} maxLength={500} editable={!busy} />}
      </View>
    </AdminDialog>
  </AdminScreen>;
}
