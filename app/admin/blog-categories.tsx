import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { toast } from 'sonner-native';
import AdminScreen from '@/components/admin/AdminScreen';
import AdminToolbar from '@/components/admin/AdminToolbar';
import AdminListRow from '@/components/admin/AdminListRow';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminButton from '@/components/admin/AdminButton';
import AdminState from '@/components/admin/AdminState';
import { AdminReasonField } from '@/components/admin/AdminReviewCard';
import { readSingleFilter } from '@/components/ui/FilterSheet';
import { space } from '@/lib/admin/adminTokens';
import { adminBlogCategoryService, type BlogCategoryRecord, type BlogCategoryDraft } from '@/lib/services/AdminBlogCategoryService';

export default function AdminBlogCategoriesRoute() {
  const [categories, setCategories] = useState<BlogCategoryRecord[]>([]);
  const [search, setSearch] = useState('');
  const [visibility, setVisibility] = useState('all');
  const [draft, setDraft] = useState<BlogCategoryDraft | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogCategoryRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try { setCategories(await adminBlogCategoryService.list()); }
    catch (failure: unknown) { setError(failure instanceof Error ? failure.message : 'Categories could not be loaded.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const visible = categories.filter(category => `${category.name} ${category.id} ${category.description}`.toLowerCase().includes(search.trim().toLowerCase())
    && (visibility === 'all' || category.isActive === (visibility === 'visible')));

  const handleSave = async () => {
    if (!draft?.name.trim() || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await adminBlogCategoryService.save(draft);
      setDraft(null);
      toast.success('Category saved');
      await load();
    } catch (failure: unknown) { toast.error(failure instanceof Error ? failure.message : 'Category could not be saved.'); }
    finally { busyRef.current = false; setBusy(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await adminBlogCategoryService.delete(deleteTarget.id);
      setDeleteTarget(null);
      toast.success('Category deleted');
      await load();
    } catch (failure: unknown) { toast.error(failure instanceof Error ? failure.message : 'Category could not be deleted.'); }
    finally { busyRef.current = false; setBusy(false); }
  };

  return <AdminScreen title="Blog categories" subtitle="Manage author category options" onRefresh={load} refreshing={loading}
    state={loading ? { kind: 'loading', variant: 'list' } : error ? { kind: 'error', message: error } : { kind: 'ready' }}
    primaryAction={{ key: 'create', label: 'Add', icon: 'plus', onPress: () => setDraft({ name: '', description: '', isActive: true, order: categories.length }) }}
    toolbar={<AdminToolbar search={{ value: search, placeholder: 'Search categories', onChange: setSearch }} filters={{ title: 'Filter categories', groups: [{ key: 'visibility', label: 'Visibility', value: visibility, defaultValue: 'all', options: [{ value: 'all', label: 'All' }, { value: 'visible', label: 'Visible' }, { value: 'hidden', label: 'Hidden' }] }], onApply: values => setVisibility(readSingleFilter(values, 'visibility') || 'all') }} resultSummary={`${visible.length} categories`} />}>
    <View style={{ gap: space.sm }}>
      {visible.map(category => <AdminListRow key={category.id} title={category.name} subtitle={`${category.id} · Order ${category.order}`} leading={{ kind: 'icon', name: 'tag' }}
        status={{ label: category.isActive ? 'Visible' : 'Hidden', tone: category.isActive ? 'positive' : 'neutral' }}
        onPress={() => setDraft(category)} overflowActions={[{ key: 'delete', label: 'Delete', icon: 'trash-2', tone: 'danger', onPress: () => setDeleteTarget(category) }]} />)}
      {!visible.length ? <AdminState kind="empty" title="No matching categories" /> : null}
    </View>
    <AdminDialog visible={Boolean(draft)} title={draft?.id ? 'Edit category' : 'Add category'} tone="positive" confirmLabel="Save" confirmDisabled={!draft?.name.trim()} busy={busy} onConfirm={() => void handleSave()} onClose={() => { if (!busy) setDraft(null); }}>
      {draft ? <View style={{ gap: space.md }}>
        <AdminReasonField label="Name" value={draft.name} maxLength={60} minHeight={44} onChangeText={name => setDraft(current => current ? { ...current, name } : null)} editable={!busy} />
        <AdminReasonField label="Description" value={draft.description} maxLength={300} onChangeText={description => setDraft(current => current ? { ...current, description } : null)} editable={!busy} />
        <AdminReasonField label="Order" value={String(draft.order)} minHeight={44} onChangeText={value => { const order = Number(value); if (Number.isFinite(order)) setDraft(current => current ? { ...current, order: Math.round(order) } : null); }} editable={!busy} />
        <AdminButton label={draft.isActive ? 'Visible · tap to hide' : 'Hidden · tap to show'} tone={draft.isActive ? 'positive' : 'neutral'} disabled={busy} onPress={() => setDraft(current => current ? { ...current, isActive: !current.isActive } : null)} />
      </View> : null}
    </AdminDialog>
    <AdminDialog visible={Boolean(deleteTarget)} title={`Delete ${deleteTarget?.name || 'category'}?`} description="Existing posts keep their category. The category stops being offered to authors." tone="danger" confirmLabel="Delete category" busy={busy} onConfirm={() => void handleDelete()} onClose={() => { if (!busy) setDeleteTarget(null); }} />
  </AdminScreen>;
}
