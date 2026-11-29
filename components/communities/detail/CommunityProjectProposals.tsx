import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PROPOSAL_CONSENT, PROPOSAL_STATUS, useCommunityProjectProposals } from '@/lib/hooks/useCommunityProjectProposals';
import type { CommunityProjectProposal } from '@/lib/types/communityProjectProposals';

type CommunityProjectProposalsProps = { communityId: string; initialSourcePostId?: string; onClearSource: () => void };
type CommunityProposalButtonProps = { label: string; disabled?: boolean; onPress: () => void };

function CommunityProposalButton({ label, disabled, onPress }: CommunityProposalButtonProps) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, opacity: disabled ? 0.55 : 1 }}>
    <Text style={{ color: colors.accentText, fontWeight: '700' }}>{label}</Text>
  </Pressable>;
}

export default function CommunityProjectProposals({ communityId, initialSourcePostId, onClearSource }: CommunityProjectProposalsProps) {
  const proposals = useCommunityProjectProposals(communityId);
  const { colors } = useAppTheme();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [approve, setApprove] = useState<CommunityProjectProposal | null>(null);
  const [decline, setDecline] = useState<CommunityProjectProposal | null>(null);
  const [withdraw, setWithdraw] = useState<CommunityProjectProposal | null>(null);
  const [reason, setReason] = useState('');

  const handleSubmit = async () => {
    if (confirmed && await proposals.submit(title, description, initialSourcePostId)) {
      setTitle(''); setDescription(''); setConfirmed(false);
      onClearSource();
    }
  };
  const handleDecision = async (proposalId: string, isApproved: boolean) => {
    if (await proposals.run({ action: 'decide', communityId, proposalId, approve: isApproved, ...(isApproved ? {} : { reason }) })) {
      setApprove(null); setDecline(null); setReason('');
    } else {
      setApprove(null);
    }
  };
  const handleWithdraw = async () => {
    if (!withdraw) return;
    await proposals.run({ action: 'withdraw', communityId, proposalId: withdraw.id });
    setWithdraw(null);
  };
  const { data, error, isWorking } = proposals;
  const box = { gap: 9, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 };
  const input = { color: colors.text, backgroundColor: colors.input, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44 };
  return <View style={{ ...box, backgroundColor: colors.surface }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Project proposals</Text>
    {error ? <><Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
      <CommunityProposalButton label="Reload" onPress={() => void proposals.load()} /></> : null}
    {!data && !error ? <ActivityIndicator accessibilityLabel="Loading proposals" /> : null}
    {data ? <>
      {data.canDecide ? <CommunityProposalButton label={data.enabled ? 'Pause new proposals' : 'Open project proposals'} disabled={isWorking}
        onPress={() => void proposals.run({ action: 'set_enabled', communityId, enabled: !data.enabled })} /> : null}
      {data.enabled ? <>
        {initialSourcePostId ? <View style={box}>
          <Text style={{ color: colors.secondaryText }}>The proposal will link to your discussion. Post text and attachments stay in the Community.</Text>
          <CommunityProposalButton label="Remove discussion link" disabled={isWorking} onPress={() => { setConfirmed(false); onClearSource(); }} />
        </View> : null}
        <Text style={{ color: colors.text }}>Project name</Text>
        <TextInput style={input} accessibilityLabel="Project name" value={title} onChangeText={setTitle} maxLength={150} />
        <Text style={{ color: colors.text }}>What would this project do?</Text>
        <TextInput style={[input, { minHeight: 96 }]} accessibilityLabel="What would this project do?" value={description}
          onChangeText={setDescription} maxLength={2500} multiline textAlignVertical="top" />
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: confirmed }} onPress={() => setConfirmed(!confirmed)} style={box}>
          <Text style={{ color: colors.text }}>{confirmed ? '☑' : '☐'} {PROPOSAL_CONSENT}</Text>
        </Pressable>
        <CommunityProposalButton label={isWorking ? 'Working…' : 'Submit proposal'} disabled={!confirmed || !title.trim() || !description.trim() || isWorking}
          onPress={() => void handleSubmit()} />
      </> : <Text style={{ color: colors.secondaryText }}>This Community is closed to new proposals.</Text>}
      {data.own.length ? <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800' }}>Your proposals</Text>
        {data.own.map((item) => <View key={item.id} style={box}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{item.title}</Text>
          <Text style={{ color: colors.secondaryText }}>{PROPOSAL_STATUS[item.status]}{item.reason ? ` · ${item.reason}` : ''}</Text>
          {item.hasDiscussionSource ? <Text style={{ color: colors.secondaryText }}>From a Community discussion</Text> : null}
          {item.status === 'pending' ? <CommunityProposalButton label="Withdraw proposal" disabled={isWorking} onPress={() => setWithdraw(item)} /> : null}
          {item.projectId ? <CommunityProposalButton label="Open project" onPress={() => {
            if (item.projectId) router.push({ pathname: '/projectManagement/[id]', params: { id: item.projectId } });
          }} /> : null}
        </View>)}
      </View> : null}
      {data.canDecide && data.pending.length ? <View style={{ gap: 8 }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800' }}>Awaiting review</Text>
        {data.pending.map((item) => <View key={item.id} style={box}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{item.title}</Text>
          <Text style={{ color: colors.secondaryText }}>{item.description}</Text>
          {item.hasDiscussionSource ? <Text style={{ color: colors.secondaryText }}>From a Community discussion</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <CommunityProposalButton label="Approve" disabled={isWorking} onPress={() => setApprove(item)} />
            <CommunityProposalButton label="Decline" disabled={isWorking} onPress={() => { setDecline(item); setReason(''); }} />
          </View>
          {decline?.id === item.id ? <>
            <Text style={{ color: colors.text }}>Reason for declining</Text>
            <TextInput style={[input, { minHeight: 64 }]} accessibilityLabel="Reason for declining" value={reason} onChangeText={setReason} maxLength={500} multiline />
            <CommunityProposalButton label="Confirm decline" disabled={isWorking || !reason.trim()} onPress={() => void handleDecision(item.id, false)} />
          </> : null}
        </View>)}
      </View> : null}
    </> : null}
    <CustomModal visible={withdraw !== null} type="warning" title="Withdraw this proposal?" isLoading={isWorking}
      message="The proposal will leave the review queue. You can submit a new proposal when the Community is accepting proposals."
      confirmText="Withdraw proposal" cancelText="Cancel" onClose={() => setWithdraw(null)} onConfirm={() => void handleWithdraw()} />
    <CustomModal visible={approve !== null} type="info" title="Approve this proposal?" isLoading={isWorking}
      message="This creates a private project owned by the proposer and adds a project card to the Community."
      confirmText="Approve and create project" cancelText="Cancel" onClose={() => setApprove(null)}
      onConfirm={() => { if (approve) void handleDecision(approve.id, true); }} />
  </View>;
}
