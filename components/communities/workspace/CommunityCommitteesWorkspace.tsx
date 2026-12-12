import { useState } from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import { useWorkspaceResource } from '@/lib/hooks/useCommunityWorkspace';
import type { CommunityCommittee } from '@/lib/types/communityWorkspace';
import { useWorkspaceConfirm, WorkspaceBadge, WorkspaceButton, WorkspaceCard, WorkspaceInput, WorkspaceItem, WorkspaceSheet, WorkspaceStatus } from './WorkspaceParts';

type Props = { communityId: string; title: string; canManage: boolean; members: { userId: string; name: string }[] };

/** Committees: smaller groups inside the Community, each with members and leads. */
export default function CommunityCommitteesWorkspace({ communityId, title, canManage, members }: Props) {
  const { colors } = useAppTheme();
  const committees = useWorkspaceResource(() => communityWorkspaceService.call({ action: 'listCommittees', communityId }), [communityId]);
  const [draft, setDraft] = useState<{ name: string; description: string } | null>(null);
  const [adding, setAdding] = useState<CommunityCommittee | null>(null);
  const [memberQuery, setMemberQuery] = useState('');
  const { confirm, modal } = useWorkspaceConfirm();
  const list = committees.data?.committees ?? [];

  const create = () => draft && committees.run(async () => {
    await communityWorkspaceService.call({ action: 'createCommittee', communityId, name: draft.name, description: draft.description });
    setDraft(null);
  });
  const change = (committeeId: string, userId: string, operation: 'add' | 'remove' | 'lead') =>
    committees.run(() => communityWorkspaceService.call({ action: 'updateCommitteeMember', communityId, committeeId, userId, operation }));
  const candidates = adding
    ? members.filter((member) => !adding.members.some((existing) => existing.userId === member.userId) && member.name.toLowerCase().includes(memberQuery.trim().toLowerCase())).slice(0, 30)
    : [];

  return (
    <WorkspaceCard title={title} description="Smaller groups that take care of part of the Community's work."
      action={canManage ? <WorkspaceButton variant="primary" label="Create a committee" onPress={() => setDraft({ name: '', description: '' })} /> : null}>
      <WorkspaceStatus isLoading={committees.isLoading && !committees.data} error={!draft ? committees.error : null} onRetry={() => void committees.reload()} empty={committees.data && !list.length ? 'No committees yet.' : null} />
      {list.map((committee) => (
        <WorkspaceItem key={committee.id}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{committee.name}</Text>
            {committee.isMember ? <WorkspaceBadge label="You're a member" tone="green" /> : null}
          </View>
          {committee.description ? <Text style={{ color: colors.secondaryText }}>{committee.description}</Text> : null}
          {committee.members.map((member) => (
            <View key={member.userId} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
              <Text style={{ flex: 1, color: colors.text }}>{member.name}</Text>
              {member.isLead ? <WorkspaceBadge label="Lead" tone="amber" /> : null}
              {canManage ? <>
                <WorkspaceButton label={member.isLead ? 'Remove as lead' : 'Make lead'} accessibilityLabel={member.isLead ? `Remove ${member.name} as lead` : `Make ${member.name} lead`} disabled={committees.isWorking} onPress={() => void change(committee.id, member.userId, 'lead')} />
                <WorkspaceButton variant="danger" label="Remove" accessibilityLabel={`Remove ${member.name}`} disabled={committees.isWorking} onPress={() => void change(committee.id, member.userId, 'remove')} />
              </> : null}
            </View>
          ))}
          {!committee.members.length ? <Text style={{ color: colors.mutedText }}>No members yet.</Text> : null}
          {canManage ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <WorkspaceButton label="Add a member" onPress={() => { setMemberQuery(''); setAdding(committee); }} />
              <WorkspaceButton variant="danger" label="Delete committee" onPress={() => confirm({
                title: 'Delete this committee?', message: `"${committee.name}" will be removed. Its members stay in the Community.`, confirmText: 'Delete',
                doneTitle: 'Committee deleted', doneMessage: 'The committee was removed.',
                onConfirm: () => committees.run(() => communityWorkspaceService.call({ action: 'deleteCommittee', communityId, committeeId: committee.id })),
              })} />
            </View>
          ) : null}
        </WorkspaceItem>
      ))}

      <WorkspaceSheet visible={Boolean(draft)} title="Create a committee" onClose={() => setDraft(null)} primaryLabel="Create" onPrimary={() => void create()}
        primaryDisabled={!draft?.name.trim()} isWorking={committees.isWorking} error={draft ? committees.error : null}>
        {draft ? <>
          <WorkspaceInput label="Name" value={draft.name} maxLength={80} onChangeText={(value) => setDraft({ ...draft, name: value })} />
          <WorkspaceInput label="What does it do? (optional)" value={draft.description} maxLength={1000} multiline onChangeText={(value) => setDraft({ ...draft, description: value })} />
        </> : null}
      </WorkspaceSheet>

      <WorkspaceSheet visible={Boolean(adding)} title={adding ? `Add to ${adding.name}` : ''} onClose={() => setAdding(null)} isWorking={committees.isWorking} error={adding ? committees.error : null}>
        <WorkspaceInput label="Search members" value={memberQuery} onChangeText={setMemberQuery} />
        {!candidates.length ? <Text style={{ color: colors.mutedText }}>No members match.</Text> : null}
        {candidates.map((member) => (
          <View key={member.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ flex: 1, color: colors.text }}>{member.name}</Text>
            <WorkspaceButton variant="primary" label="Add" accessibilityLabel={`Add ${member.name}`} disabled={committees.isWorking}
              onPress={() => adding && void change(adding.id, member.userId, 'add').then((ok) => { if (ok) setAdding(null); })} />
          </View>
        ))}
      </WorkspaceSheet>
      {modal}
    </WorkspaceCard>
  );
}
