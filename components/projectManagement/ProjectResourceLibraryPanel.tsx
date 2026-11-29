import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { ProjectButton, ProjectSegmented } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectResourceLibrary } from '@/lib/hooks/useProjectResourceLibrary';
import {
  isProjectResourceQuantity, newProjectResourceId, PROJECT_RESOURCE_KINDS, PROJECT_RESOURCE_MAX_QUANTITY,
  type ProjectResourceInventory, type ProjectResourceKind, type ProjectResourceLibraryItem,
} from '@/lib/types/projectResources';

type ProjectResourceLibraryPanelProps = {
  projectId: string;
  inventory: ProjectResourceInventory;
  disabled: boolean;
  /** Reload the day's schedule after a link changes, so stock and blocks refresh. */
  onLinksChanged: () => void;
};

type LibraryDraft = { id: string; kind: ProjectResourceKind; resourceName: string; notes: string; stock: number };

const kindLabel = (kind: ProjectResourceKind) => PROJECT_RESOURCE_KINDS.find(({ value }) => value === kind)?.label ?? kind;

/** Owner only (EPROJECTS_RESOURCE_LIBRARY): share an inventory resource with the owner's other projects. */
export default function ProjectResourceLibraryPanel({ projectId, inventory, disabled, onLinksChanged }: ProjectResourceLibraryPanelProps) {
  const { colors } = useAppTheme();
  const { library, busy, error, request, load } = useProjectResourceLibrary();
  const [open, setOpen] = useState(false);
  const [unlinking, setUnlinking] = useState<{ libraryItemId: string; name: string } | null>(null);
  const [draft, setDraft] = useState<LibraryDraft | null>(null);
  const [stockEdits, setStockEdits] = useState<Record<string, number>>({});
  const locked = busy || disabled;
  const inputStyle = { color: colors.text, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 46, paddingHorizontal: 12 };

  const linkedTo = (inventoryItemId: string): ProjectResourceLibraryItem | undefined => library?.items.find((item) =>
    item.links.some((link) => link.projectId === projectId && link.inventoryItemId === inventoryItemId));

  const handleLink = async (inventoryItemId: string, libraryItemId: string | null) => {
    if (!library) return;
    const ok = await request({
      action: 'library_link', projectId, inventoryItemId, libraryItemId: libraryItemId ?? newProjectResourceId(),
      expectedLibraryRevision: library.revision, expectedInventoryRevision: inventory.revision,
      ...(libraryItemId ? {} : { createFromInventory: true as const }),
    });
    if (ok) onLinksChanged();
  };
  const handleUnlink = async () => {
    if (!library || !unlinking) return;
    if (await request({ action: 'library_unlink', projectId, libraryItemId: unlinking.libraryItemId, expectedLibraryRevision: library.revision })) {
      setUnlinking(null);
      onLinksChanged();
    }
  };
  const handleSaveItem = async (item: Omit<ProjectResourceLibraryItem, 'links'>) => {
    if (!library) return false;
    const ok = await request({ action: 'library_save', expectedLibraryRevision: library.revision, item });
    if (ok) onLinksChanged();
    return ok;
  };
  const shareable = inventory.items.filter((item) => !item.archived || item.libraryLink);

  return (
    <View style={{ gap: 10 }}>
      <ProjectButton variant="secondary" label={open ? 'Close shared resources' : 'Share resources across my projects'} onPress={() => {
        setOpen(!open);
        if (!open && !library) void load();
      }} />
      {open ? <View style={{ gap: 10 }}>
        <Text style={{ color: colors.secondaryText }}>
          Link a resource to your personal library so reservations in every project you own count against one stock. Managers of your other projects see only that it is unavailable, never this project&apos;s name or reservations.
        </Text>
        {busy && !library ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading your resource library…</Text> : null}
        {error ? <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
          <ProjectButton label="Reload library" variant="secondary" isDisabled={busy} onPress={() => void load()} />
        </View> : null}
        {library ? <>
          {shareable.length === 0 ? <Text style={{ color: colors.secondaryText }}>Add a resource to this project&apos;s inventory first.</Text> : shareable.map((item) => {
            const linked = linkedTo(item.id);
            const options = library.items.filter((entry) => !entry.archived && entry.kind === item.kind && !entry.links.some((link) => link.projectId === projectId));
            return (
              <View key={item.id} style={{ gap: 6, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 8 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{item.resourceName}</Text>
                <Text style={{ color: colors.secondaryText }}>{linked ? `Shared as “${linked.resourceName}” · ${linked.stock} stocked across your projects` : 'Not shared'}</Text>
                {linked ? (
                  <ProjectButton label="Stop sharing" accessibilityLabel={`Stop sharing ${item.resourceName}`} variant="secondary" isDisabled={locked}
                    onPress={() => setUnlinking({ libraryItemId: linked.id, name: item.resourceName })} />
                ) : item.libraryLink ? (
                  <Text style={{ color: colors.secondaryText }}>Shared from a library you no longer manage here.</Text>
                ) : <View style={{ gap: 6 }}>
                  <ProjectButton label="Share as a new library resource" accessibilityLabel={`Share ${item.resourceName} as a new library resource`} variant="secondary"
                    isDisabled={locked} onPress={() => void handleLink(item.id, null)} />
                  {options.map((entry) => (
                    <ProjectButton key={entry.id} label={`Link to ${entry.resourceName} (${entry.stock} stocked)`} accessibilityLabel={`Link ${item.resourceName} to library resource ${entry.resourceName}`}
                      variant="secondary" isDisabled={locked} onPress={() => void handleLink(item.id, entry.id)} />
                  ))}
                </View>}
              </View>
            );
          })}
          {unlinking ? <View style={{ gap: 8 }} accessibilityLabel="Confirm stop sharing">
            <Text style={{ color: colors.text, fontWeight: '700' }}>Stop sharing {unlinking.name}?</Text>
            <Text style={{ color: colors.secondaryText }}>Existing reservations stay. New reservations are checked against this project only.</Text>
            <ProjectButton label="Keep sharing" variant="secondary" isDisabled={locked} onPress={() => setUnlinking(null)} />
            <ProjectButton label="Stop sharing" variant="danger" isDisabled={locked} onPress={() => void handleUnlink()} />
          </View> : null}

          <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>My resource library</Text>
          {library.items.length === 0 ? <Text style={{ color: colors.secondaryText }}>Your library is empty.</Text> : library.items.map((item) => {
            const stock = stockEdits[item.id] ?? item.stock;
            return (
              <View key={item.id} style={{ gap: 6, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 8 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{item.resourceName}</Text>
                <Text style={{ color: colors.secondaryText }}>
                  {kindLabel(item.kind)} · {item.stock} stocked{item.archived ? ' · Retired' : ''}{item.links.length ? ` · Used in ${item.links.map((link) => link.projectName).join(', ')}` : ' · Not linked'}
                </Text>
                <TextInput accessibilityLabel={`Stock for ${item.resourceName}`} keyboardType="number-pad" maxLength={String(PROJECT_RESOURCE_MAX_QUANTITY).length}
                  value={stock ? String(stock) : ''} editable={!locked} style={inputStyle}
                  onChangeText={(value) => { if (/^\d*$/.test(value)) setStockEdits({ ...stockEdits, [item.id]: Number(value) }); }} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <ProjectButton label="Save stock" accessibilityLabel={`Save stock for ${item.resourceName}`} variant="secondary"
                    isDisabled={locked || !isProjectResourceQuantity(stock) || stock === item.stock} onPress={() => void handleSaveItem({ ...item, stock })} />
                  <ProjectButton label={item.archived ? 'Restore' : 'Retire'} accessibilityLabel={`${item.archived ? 'Restore' : 'Retire'} library resource ${item.resourceName}`}
                    variant="secondary" isDisabled={locked} onPress={() => void handleSaveItem({ ...item, archived: !item.archived })} />
                </View>
              </View>
            );
          })}
          {draft ? <View style={{ gap: 8 }}>
            {!locked ? <ProjectSegmented accessibilityLabel="Library resource type" options={PROJECT_RESOURCE_KINDS} value={draft.kind} onChange={(kind) => setDraft({ ...draft, kind })} /> : null}
            <Text style={{ color: colors.text, fontWeight: '700' }}>Library resource name</Text>
            <TextInput accessibilityLabel="Library resource name" value={draft.resourceName} maxLength={80} editable={!locked}
              onChangeText={(resourceName) => setDraft({ ...draft, resourceName })} style={inputStyle} />
            <Text style={{ color: colors.text, fontWeight: '700' }}>Library stock</Text>
            <TextInput accessibilityLabel="Library stock" keyboardType="number-pad" maxLength={String(PROJECT_RESOURCE_MAX_QUANTITY).length}
              value={draft.stock ? String(draft.stock) : ''} editable={!locked} style={inputStyle}
              onChangeText={(value) => { if (/^\d*$/.test(value)) setDraft({ ...draft, stock: Number(value) }); }} />
            <ProjectButton label="Save library resource" isDisabled={locked || !draft.resourceName.trim() || !isProjectResourceQuantity(draft.stock)}
              onPress={() => void handleSaveItem({ ...draft, archived: false }).then((ok) => { if (ok) setDraft(null); })} />
            <ProjectButton label="Cancel" variant="secondary" isDisabled={locked} onPress={() => setDraft(null)} />
          </View> : (
            <ProjectButton label="Add library resource" variant="secondary" isDisabled={locked}
              onPress={() => setDraft({ id: newProjectResourceId(), kind: 'equipment', resourceName: '', notes: '', stock: 1 })} />
          )}
        </> : null}
      </View> : null}
    </View>
  );
}
