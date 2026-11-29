import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Package } from 'lucide-react-native';
import { PanelHeader } from '@/components/projectManagement/ProjectPanelParts';
import { ProjectButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectMaterials } from '@/lib/hooks/useProjectMaterials';
import { PROJECT_MATERIAL_MAX_STOCK } from '@/lib/types/projectMaterials';

type ProjectMaterialsPanelProps = { projectId: string };

function ProjectMaterialForm({ form }: { form: ReturnType<typeof useProjectMaterials> }) {
  const { colors } = useAppTheme();
  const { draft, busy } = form;
  if (!draft) return null;

  const input = { color: colors.text, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 46, paddingHorizontal: 12 };
  const label = { color: colors.text };
  const quantityLabel = draft.action === 'add' ? 'Starting quantity' : 'Quantity to record';
  return <View style={{ gap: 8 }}>
    {form.error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructiveText }}>{form.error}</Text> : null}
    {draft.action === 'add' ? <>
      <Text style={label}>Material name</Text>
      <TextInput accessibilityLabel="Material name" maxLength={80} style={input} editable={!busy} value={draft.name}
        onChangeText={(name) => form.setDraft({ ...draft, name })} />
      <Text style={label}>Unit of measure</Text>
      <TextInput accessibilityLabel="Unit of measure" placeholder="For example, rolls" placeholderTextColor={colors.mutedText}
        maxLength={24} style={input} editable={!busy} value={draft.unit} onChangeText={(unit) => form.setDraft({ ...draft, unit })} />
    </> : <Text style={{ color: colors.text, fontWeight: '700' }}>
      {draft.direction === 'restock' ? 'Restock' : 'Record use of'} {draft.material.name}
    </Text>}
    <Text style={label}>{quantityLabel}</Text>
    <TextInput accessibilityLabel={quantityLabel} keyboardType="number-pad" maxLength={String(PROJECT_MATERIAL_MAX_STOCK).length}
      style={input} editable={!busy} value={draft.quantity}
      onChangeText={(quantity) => { if (/^\d*$/.test(quantity)) form.setDraft({ ...draft, quantity }); }} />
    {draft.action === 'adjust' ? <>
      <Text style={label}>Reason for stock change</Text>
      <TextInput accessibilityLabel="Reason for stock change" maxLength={160} style={input} editable={!busy}
        value={draft.reason} onChangeText={(reason) => form.setDraft({ ...draft, reason })} />
    </> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <ProjectButton label="Save material stock" isDisabled={busy || !form.valid} onPress={() => void form.save()} />
      <ProjectButton label="Cancel stock change" variant="secondary" isDisabled={busy} onPress={() => form.setDraft(null)} />
    </View>
  </View>;
}

function ProjectMaterialsDetails({ projectId }: ProjectMaterialsPanelProps) {
  const { colors } = useAppTheme();
  const form = useProjectMaterials(projectId);
  const { inventory, draft, busy } = form;
  const [shown, setShown] = useState(20);

  return <View style={{ gap: 10 }}>
    {busy && !inventory ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading materials…</Text> : null}
    {form.error && !draft ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructiveText }}>{form.error}</Text> : null}
    {form.saved ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>Material stock saved.</Text> : null}
    {inventory || form.error ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {inventory?.canEdit && !draft ? <ProjectButton label="Add material" isDisabled={busy} onPress={() => form.begin()} /> : null}
      <ProjectButton label="Refresh stock" variant="secondary" isDisabled={busy} onPress={() => void form.reload()} />
    </View> : null}
    {inventory?.canEdit && draft?.action === 'add' ? <ProjectMaterialForm form={form} /> : null}
    {inventory?.items.length === 0 ? <Text style={{ color: colors.secondaryText }}>No materials recorded yet.</Text> : null}
    {inventory?.items.slice(0, shown).map((material) => <View key={material.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{material.name}</Text>
      <Text style={{ color: colors.secondaryText }}>
        {material.stock} {material.unit} on hand{material.stock === 0 ? ' · Out of stock' : ''}
      </Text>
      {material.latestAdjustment ? <Text style={{ color: colors.secondaryText }}>
        {material.latestAdjustment.direction === 'restock' ? 'Added' : 'Used'} {material.latestAdjustment.quantity} {material.unit} · {material.latestAdjustment.reason}
      </Text> : null}
      {inventory.canEdit && draft?.action === 'adjust' && draft.material.id === material.id ? <ProjectMaterialForm form={form} /> : null}
      {inventory.canEdit && !draft ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ProjectButton label="Restock" accessibilityLabel={`Restock ${material.name}`} variant="secondary" isDisabled={busy}
          onPress={() => form.begin(material, 'restock')} />
        <ProjectButton label="Record use" accessibilityLabel={`Record use of ${material.name}`} variant="secondary" isDisabled={busy || material.stock === 0}
          onPress={() => form.begin(material)} />
      </View> : null}
    </View>)}
    {inventory && shown < inventory.items.length ? <ProjectButton label="Show more materials" variant="secondary" onPress={() => setShown(shown + 20)} /> : null}
  </View>;
}

export default function ProjectMaterialsPanel({ projectId }: ProjectMaterialsPanelProps) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  return <ProjectSection>
    <PanelHeader icon={<Package size={18} color={colors.accent} />} title="Project materials" description="Track supplies on hand, restocks and use."
      action={<ProjectButton variant="secondary" label={open ? 'Close' : 'Open'}
        accessibilityLabel={open ? 'Close project materials' : 'Open project materials'} onPress={() => setOpen(!open)} />} />
    {open ? <ProjectMaterialsDetails key={projectId} projectId={projectId} /> : null}
  </ProjectSection>;
}
