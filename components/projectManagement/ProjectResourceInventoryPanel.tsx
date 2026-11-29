import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { ProjectButton, ProjectSegmented } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import {
  isProjectResourceQuantity, newProjectResourceId, PROJECT_RESOURCE_MAX_QUANTITY, PROJECT_RESOURCE_KINDS, type ProjectResourceInventory, type ProjectResourceInventoryItem,
} from '@/lib/types/projectResources';

type ProjectResourceInventoryPanelProps = {
  inventory: ProjectResourceInventory;
  canEdit: boolean;
  busy: boolean;
  supportsQuantities: boolean;
  onSave: (item: ProjectResourceInventoryItem, expectedRevision: number) => Promise<boolean>;
};

export default function ProjectResourceInventoryPanel({ inventory, canEdit, busy, supportsQuantities, onSave }: ProjectResourceInventoryPanelProps) {
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<ProjectResourceInventoryItem | null>(null);
  const [draftRevision, setDraftRevision] = useState(inventory.revision);
  const editing = draft !== null && inventory.items.some((item) => item.id === draft.id);
  const stock = draft?.stock ?? 1;

  const handleBegin = (item?: ProjectResourceInventoryItem) => {
    setDraftRevision(inventory.revision);
    setDraft(item ?? { id: newProjectResourceId(), kind: 'equipment', resourceName: '', notes: '', archived: false });
  };
  const handleSave = async () => {
    if (!draft || !isProjectResourceQuantity(stock)) return;
    if (await onSave(supportsQuantities ? { ...draft, stock } : draft, draftRevision)) setDraft(null);
  };

  const inputStyle = { color: colors.text, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 46, paddingHorizontal: 12 };
  return (
    <View style={{ gap: 10 }}>
      <ProjectButton variant="secondary" label={expanded ? 'Close resource inventory' : 'Resource inventory'} onPress={() => setExpanded(!expanded)} />
      {expanded ? <View style={{ gap: 10 }}>
        {inventory.items.length === 0 ? <Text style={{ color: colors.secondaryText }}>No resources saved yet.</Text> : inventory.items.map((item) => (
          <View key={item.id} style={{ gap: 5, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 8 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{item.resourceName}</Text>
            <Text style={{ color: colors.secondaryText }}>
              {PROJECT_RESOURCE_KINDS.find(({ value }) => value === item.kind)?.label}{item.libraryLink ? ` · Shared across the owner's projects · ${item.libraryLink.stock} stocked` : supportsQuantities ? ` · ${item.stock ?? 1} stocked` : ''}{item.archived || item.libraryLink?.archived ? ' · Retired' : ''}
            </Text>
            {item.notes ? <Text style={{ color: colors.secondaryText }}>{item.notes}</Text> : null}
            {canEdit ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <ProjectButton label="Edit" accessibilityLabel={`Edit inventory resource ${item.resourceName}`} variant="secondary"
                isDisabled={busy} onPress={() => handleBegin(item)} />
              <ProjectButton label={item.archived ? 'Restore' : 'Retire'} accessibilityLabel={`${item.archived ? 'Restore' : 'Retire'} ${item.resourceName}`}
                variant="secondary" isDisabled={busy} onPress={() => { setDraft(null); void onSave({ ...item, archived: !item.archived }, inventory.revision); }} />
            </View> : null}
          </View>
        ))}
        {canEdit && draft ? <View style={{ gap: 8 }}>
          {editing ? <Text style={{ color: colors.text, fontWeight: '700' }}>Edit {draft.resourceName}</Text> : <>
            {!busy ? <ProjectSegmented accessibilityLabel="Inventory resource type" options={PROJECT_RESOURCE_KINDS} value={draft.kind}
              onChange={(kind) => setDraft({ ...draft, kind })} /> : null}
            <Text style={{ color: colors.text, fontWeight: '700' }}>Inventory resource name</Text>
            <TextInput accessibilityLabel="Inventory resource name" value={draft.resourceName} maxLength={80} editable={!busy}
              onChangeText={(resourceName) => setDraft({ ...draft, resourceName })} style={inputStyle} />
          </>}
          {supportsQuantities ? <>
            <Text style={{ color: colors.text, fontWeight: '700' }}>Stock quantity</Text>
            <TextInput accessibilityLabel="Stock quantity" keyboardType="number-pad" maxLength={String(PROJECT_RESOURCE_MAX_QUANTITY).length}
              value={stock ? String(stock) : ''} editable={!busy} style={inputStyle} onChangeText={(value) => {
                if (/^\d*$/.test(value)) setDraft({ ...draft, stock: Number(value) });
              }} />
            {editing ? <Text style={{ color: colors.secondaryText }}>Lowering stock keeps existing reservations.</Text> : null}
            {editing && inventory.items.find((item) => item.id === draft.id)?.libraryLink ? (
              <Text style={{ color: colors.secondaryText }}>While this resource is shared, the owner&apos;s library stock applies instead.</Text>
            ) : null}
          </> : null}
          <Text style={{ color: colors.text, fontWeight: '700' }}>Inventory notes (optional)</Text>
          <TextInput accessibilityLabel="Inventory notes (optional)" value={draft.notes} maxLength={160} editable={!busy}
            onChangeText={(notes) => setDraft({ ...draft, notes })} style={inputStyle} />
          <ProjectButton label="Save inventory resource" isDisabled={busy || !draft.resourceName.trim() || !isProjectResourceQuantity(stock)} onPress={() => void handleSave()} />
          <ProjectButton label="Cancel inventory edit" variant="secondary" isDisabled={busy} onPress={() => setDraft(null)} />
        </View> : canEdit ? (
          <ProjectButton label="Add inventory resource" variant="secondary" isDisabled={busy} onPress={() => handleBegin()} />
        ) : null}
      </View> : null}
    </View>
  );
}
