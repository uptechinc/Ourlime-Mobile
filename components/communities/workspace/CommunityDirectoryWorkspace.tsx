import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import { useWorkspaceResource } from '@/lib/hooks/useCommunityWorkspace';
import UserAvatar from '@/components/ui/UserAvatar';
import {
  COMMUNITY_DIRECTORY_FIELD_LABELS,
  COMMUNITY_DIRECTORY_FIELDS,
  type CommunityDirectoryEntry,
  type CommunityDirectoryFieldVisibility,
  type CommunityDirectoryProfile,
} from '@/lib/types/communityWorkspace';
import { WorkspaceBadge, WorkspaceButton, WorkspaceCard, WorkspaceChoice, WorkspaceInput, WorkspaceItem, WorkspaceSheet, WorkspaceStatus, WorkspaceToggle } from './WorkspaceParts';

type Props = { communityId: string; title: string; canJoin: boolean; onOpenProfile: (entry: CommunityDirectoryEntry) => void };

const VISIBILITY_OPTIONS: { value: CommunityDirectoryFieldVisibility; label: string }[] = [
  { value: 'members', label: 'Members' },
  { value: 'staff', label: 'Admins only' },
  { value: 'hidden', label: 'Nobody' },
];

/** Member directory: members choose to be listed and who sees each field of their card. */
export default function CommunityDirectoryWorkspace({ communityId, title, canJoin, onOpenProfile }: Props) {
  const { colors } = useAppTheme();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const directory = useWorkspaceResource(() => communityWorkspaceService.call({ action: 'listDirectory', communityId, query: submitted }), [communityId, submitted]);
  const [profile, setProfile] = useState<CommunityDirectoryProfile | null>(null);
  const entries = directory.data?.items ?? [];

  const openProfile = () => directory.run(async () => setProfile(await communityWorkspaceService.call({ action: 'getDirectoryProfile', communityId })), false);
  const saveProfile = () => profile && directory.run(async () => {
    await communityWorkspaceService.call({ action: 'saveDirectoryProfile', communityId, profile });
    setProfile(null);
  });
  const loadMore = () => directory.data?.nextCursor && directory.run(async () => {
    const page = await communityWorkspaceService.call({ action: 'listDirectory', communityId, query: submitted, cursor: directory.data?.nextCursor });
    directory.setData({ items: [...entries, ...page.items], nextCursor: page.nextCursor });
  }, false);

  return (
    <WorkspaceCard title={title} description="Members who chose to be listed. Each person decides what others see."
      action={canJoin ? <WorkspaceButton label="My directory card" disabled={directory.isWorking} onPress={() => void openProfile()} /> : null}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <View style={{ flex: 1 }}><WorkspaceInput label="Search the directory" value={query} maxLength={80} onChangeText={setQuery} /></View>
        <WorkspaceButton variant="primary" label="Search" onPress={() => setSubmitted(query.trim())} />
      </View>
      <WorkspaceStatus isLoading={directory.isLoading} error={!profile ? directory.error : null} onRetry={() => void directory.reload()}
        empty={directory.data && !entries.length ? (submitted ? 'Nobody matches that search.' : 'Nobody is listed yet.') : null} />
      {!directory.isLoading ? entries.map((entry) => (
        <WorkspaceItem key={entry.userId} onPress={() => onOpenProfile(entry)} accessibilityLabel={`View ${entry.name}'s profile`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <UserAvatar userId={entry.userId} profileImage={entry.profileImage || null} firstName={entry.name} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>{entry.name}</Text>
              {entry.userName ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>@{entry.userName}</Text> : null}
            </View>
            {entry.role !== 'member' && entry.role !== 'none' ? <WorkspaceBadge label={entry.role.charAt(0).toUpperCase() + entry.role.slice(1)} tone="green" /> : null}
          </View>
          {COMMUNITY_DIRECTORY_FIELDS.filter((field) => entry.fields[field]).map((field) => (
            <Text key={field} style={{ color: colors.secondaryText }}><Text style={{ fontWeight: '700' }}>{COMMUNITY_DIRECTORY_FIELD_LABELS[field]}: </Text>{entry.fields[field]}</Text>
          ))}
        </WorkspaceItem>
      )) : null}
      {directory.data?.nextCursor ? <WorkspaceButton label="Show more" disabled={directory.isWorking} onPress={() => void loadMore()} /> : null}

      <WorkspaceSheet visible={Boolean(profile)} title="My directory card" onClose={() => setProfile(null)} primaryLabel="Save" onPrimary={() => void saveProfile()} isWorking={directory.isWorking} error={profile ? directory.error : null}>
        {profile ? <>
          <WorkspaceToggle label="List me in this directory" description="Your name and photo show to members. Choose who sees each detail below." value={profile.listed} onValueChange={(listed) => setProfile({ ...profile, listed })} />
          {COMMUNITY_DIRECTORY_FIELDS.map((field) => (
            <View key={field} style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
              <WorkspaceInput label={COMMUNITY_DIRECTORY_FIELD_LABELS[field]} value={profile.fields[field]} maxLength={200}
                onChangeText={(value) => setProfile({ ...profile, fields: { ...profile.fields, [field]: value } })} />
              <WorkspaceChoice label="Visible to" value={profile.visibility[field]} options={VISIBILITY_OPTIONS}
                onChange={(value) => setProfile({ ...profile, visibility: { ...profile.visibility, [field]: value } })} />
            </View>
          ))}
        </> : null}
      </WorkspaceSheet>
    </WorkspaceCard>
  );
}
