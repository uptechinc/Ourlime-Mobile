import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { FileText, Star } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceErrorMessage, communityWorkspaceService, type CommunityPickedFile } from '@/lib/services/CommunityWorkspaceService';
import { useWorkspaceResource } from '@/lib/hooks/useCommunityWorkspace';
import {
  COMMUNITY_RESOURCE_CATEGORIES,
  COMMUNITY_RESOURCE_CATEGORY_LABELS,
  COMMUNITY_RESOURCE_FILE_MAX_BYTES,
  COMMUNITY_RESOURCE_FILE_TYPES,
  formatCommunityFileSize,
  isCommunityResourceFileType,
  type CommunityResource,
  type CommunityResourceCategory,
} from '@/lib/types/communityWorkspace';
import { useWorkspaceConfirm, WorkspaceBadge, WorkspaceButton, WorkspaceCard, WorkspaceChoice, WorkspaceInput, WorkspaceItem, WorkspaceSheet, WorkspaceStatus } from './WorkspaceParts';

type Props = { communityId: string; title: string; currentUserId: string; canUpload: boolean; canManage: boolean };
type CategoryFilter = CommunityResourceCategory | 'all';
type Draft = { mode: 'file' | 'link'; title: string; description: string; url: string; file: CommunityPickedFile | null; category: CommunityResourceCategory };

const FILE_KINDS = [...new Set(Object.values(COMMUNITY_RESOURCE_FILE_TYPES))].join(', ');
const MAX_MB = Math.round(COMMUNITY_RESOURCE_FILE_MAX_BYTES / (1024 * 1024));

function fileProblem(file: CommunityPickedFile | null): string | null {
  if (!file) return null;
  if (file.mimeType && !isCommunityResourceFileType(file.mimeType.toLowerCase())) return `Choose a ${FILE_KINDS} file.`;
  if (file.size && file.size > COMMUNITY_RESOURCE_FILE_MAX_BYTES) return `Files can be at most ${MAX_MB} MB.`;
  return null;
}

/** Resource library: links to documents, guides and recordings, sorted with featured items first. */
export default function CommunityResourcesWorkspace({ communityId, title, currentUserId, canUpload, canManage }: Props) {
  const { colors } = useAppTheme();
  const [category, setCategory] = useState<CategoryFilter>('all');
  const resources = useWorkspaceResource(() => communityWorkspaceService.call({ action: 'listResources', communityId, category: category === 'all' ? null : category }), [communityId, category]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const { confirm, modal } = useWorkspaceConfirm();
  const list = resources.data?.resources ?? [];

  const problem = draft?.mode === 'file' ? fileProblem(draft.file) : null;
  const ready = Boolean(draft?.title.trim() && (draft.mode === 'file' ? draft.file && !problem : /^https:\/\/\S+\.\S+/.test(draft.url.trim())));

  const create = () => draft && ready && resources.run(async () => {
    const details = { title: draft.title, description: draft.description, category: draft.category };
    if (draft.mode === 'file' && draft.file) await communityWorkspaceService.addResourceFile(communityId, draft.file, details);
    else await communityWorkspaceService.call({ action: 'createResource', communityId, resource: { ...details, url: draft.url } });
    setDraft(null);
  });

  const pickFile = async () => {
    if (!draft) return;
    const result = await DocumentPicker.getDocumentAsync({ type: Object.keys(COMMUNITY_RESOURCE_FILE_TYPES), multiple: false, copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setDraft({ ...draft, file: { uri: asset.uri, name: asset.name, mimeType: asset.mimeType, size: asset.size }, title: draft.title || asset.name.replace(/\.[^.]+$/, '') });
  };

  const open = (resource: CommunityResource) => resources.run(async () => {
    // Uploaded files open through a short-lived signed link from the server.
    const url = resource.kind === 'file' ? (await communityWorkspaceService.call({ action: 'openResource', communityId, resourceId: resource.id })).url : resource.url;
    await Linking.openURL(url).catch((error: unknown) => { throw new Error(communityWorkspaceErrorMessage(error, 'The resource could not be opened.')); });
  }, false);

  return (
    <WorkspaceCard title={title} description="Useful links shared with the Community."
      action={canUpload ? <WorkspaceButton variant="primary" label="Add a resource" onPress={() => setDraft({ mode: 'file', title: '', description: '', url: 'https://', file: null, category: 'document' })} /> : null}>
      <WorkspaceChoice value={category} onChange={setCategory}
        options={[{ value: 'all' as CategoryFilter, label: 'All' }, ...COMMUNITY_RESOURCE_CATEGORIES.map((value) => ({ value: value as CategoryFilter, label: COMMUNITY_RESOURCE_CATEGORY_LABELS[value] }))]} />
      <WorkspaceStatus isLoading={resources.isLoading} error={!draft ? resources.error : null} onRetry={() => void resources.reload()} empty={resources.data && !list.length ? 'No resources yet.' : null} />
      {!resources.isLoading ? list.map((resource) => (
        <WorkspaceItem key={resource.id}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {resource.featured ? <Star size={14} color={colors.warning} accessibilityLabel="Featured" /> : null}
            <WorkspaceBadge label={COMMUNITY_RESOURCE_CATEGORY_LABELS[resource.category]} />
            {resource.kind === 'file' ? <WorkspaceBadge tone="green" label={`${COMMUNITY_RESOURCE_FILE_TYPES[resource.contentType] ?? 'File'} · ${formatCommunityFileSize(resource.size)}`} /> : null}
          </View>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{resource.title}</Text>
          {resource.description ? <Text style={{ color: colors.secondaryText }}>{resource.description}</Text> : null}
          <Text style={{ color: colors.mutedText, fontSize: 12 }}>Shared by {resource.authorName}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <WorkspaceButton variant="primary" label="Open" accessibilityLabel={`Open ${resource.title}`} disabled={resources.isWorking} onPress={() => void open(resource)} />
            {canManage ? <WorkspaceButton label={resource.featured ? 'Unfeature' : 'Feature'} disabled={resources.isWorking}
              onPress={() => void resources.run(() => communityWorkspaceService.call({ action: 'featureResource', communityId, resourceId: resource.id, featured: !resource.featured }))} /> : null}
            {canManage || resource.createdBy === currentUserId ? <WorkspaceButton variant="danger" label="Remove" onPress={() => confirm({
              title: 'Remove this resource?', message: `"${resource.title}" will be removed from the library.`, confirmText: 'Remove',
              doneTitle: 'Resource removed', doneMessage: 'The link is no longer in the library.',
              onConfirm: () => resources.run(() => communityWorkspaceService.call({ action: 'deleteResource', communityId, resourceId: resource.id })),
            })} /> : null}
          </View>
        </WorkspaceItem>
      )) : null}

      <WorkspaceSheet visible={Boolean(draft)} title="Add a resource" onClose={() => setDraft(null)} primaryLabel="Add" onPrimary={() => void create()}
        primaryDisabled={!ready} isWorking={resources.isWorking} error={draft ? resources.error : null}>
        {draft ? <>
          <WorkspaceChoice label="Type" value={draft.mode} onChange={(mode) => setDraft({ ...draft, mode })}
            options={[{ value: 'file', label: 'Upload a file' }, { value: 'link', label: 'Add a link' }]} />
          <WorkspaceInput label="Title" value={draft.title} maxLength={150} onChangeText={(value) => setDraft({ ...draft, title: value })} />
          {draft.mode === 'file' ? (
            <View style={{ gap: 6 }}>
              <WorkspaceButton label={draft.file ? 'Choose a different file' : 'Choose a file'} onPress={() => void pickFile()} />
              {draft.file ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <FileText size={16} color={colors.icon} />
                  <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{draft.file.name}{draft.file.size ? ` · ${formatCommunityFileSize(draft.file.size)}` : ''}</Text>
                </View>
              ) : null}
              <Text style={{ color: problem ? colors.destructiveText : colors.mutedText, fontSize: 12 }}>{problem ?? `${FILE_KINDS}. Up to ${MAX_MB} MB.`}</Text>
            </View>
          ) : (
            <WorkspaceInput label="Link (https)" value={draft.url} maxLength={2000} autoCapitalize="none" keyboardType="url" onChangeText={(value) => setDraft({ ...draft, url: value })} />
          )}
          <WorkspaceInput label="Description (optional)" value={draft.description} maxLength={1000} multiline onChangeText={(value) => setDraft({ ...draft, description: value })} />
          <WorkspaceChoice label="Category" value={draft.category} onChange={(value) => setDraft({ ...draft, category: value })}
            options={COMMUNITY_RESOURCE_CATEGORIES.map((value) => ({ value, label: COMMUNITY_RESOURCE_CATEGORY_LABELS[value] }))} />
        </> : null}
      </WorkspaceSheet>
      {modal}
    </WorkspaceCard>
  );
}
