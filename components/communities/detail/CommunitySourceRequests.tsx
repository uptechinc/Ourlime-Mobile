import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { SOURCE_REQUEST_STATUS, useCommunitySourceRequests } from '@/lib/hooks/useCommunitySourceRequests';
import type { CommunitySourceIncomingRequest, CommunitySourceOutgoingRequest } from '@/lib/types/communitySourceConsent';

type CommunitySourceRequestsProps = { communityId: string; userId: string };
type Pending = { kind: 'accept' | 'decline' | 'revoke'; request: CommunitySourceIncomingRequest } | { kind: 'withdraw'; request: CommunitySourceOutgoingRequest };
type SourceButtonProps = { label: string; disabled?: boolean; onPress: () => void };

const DIALOG = {
  accept: { title: 'Link your discussion to this task?', type: 'info', confirm: 'Allow and create task',
    message: 'The requester’s task is created in their project with your discussion recorded as its source and you credited as the author. Your post text is not copied. You can remove the link later.' },
  decline: { title: 'Decline this request?', type: 'warning', confirm: 'Decline',
    message: 'No task is created and the requester cannot ask again about this discussion for the same project.' },
  revoke: { title: 'Remove the link to your discussion?', type: 'danger', confirm: 'Remove link',
    message: 'The project keeps the requester’s own task wording, but it will no longer record your discussion as its source.' },
  withdraw: { title: 'Withdraw this request?', type: 'warning', confirm: 'Withdraw request',
    message: 'The author will no longer be asked. You can send a new request later.' },
} as const;

function SourceButton({ label, disabled, onPress }: SourceButtonProps) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, opacity: disabled ? 0.55 : 1 }}>
    <Text style={{ color: colors.accentText, fontWeight: '700' }}>{label}</Text>
  </Pressable>;
}

/** The Projects tab's requests to link Community discussions as project task sources (the website shows the same). */
export function CommunitySourceRequests({ communityId, userId }: CommunitySourceRequestsProps) {
  const requests = useCommunitySourceRequests(communityId, userId);
  const { colors } = useAppTheme();
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState('');
  const { data, error, isWorking } = requests;
  if (requests.unavailable || (data && data.incoming.length === 0 && data.outgoing.length === 0 && !error)) return null;

  const handleConfirm = async () => {
    if (!pending) return;
    const { kind, request } = pending;
    setNotice('');
    const result = kind === 'withdraw' ? await requests.run({ action: 'withdraw_source', communityId, consentId: request.id })
      : kind === 'revoke' ? await requests.run({ action: 'revoke_source', communityId, consentId: request.id })
        : await requests.run({ action: 'respond_source', communityId, consentId: request.id, accept: kind === 'accept', ...(kind === 'accept' ? { consent: true as const } : {}) });
    if (result && 'status' in result && result.status === 'expired') setNotice('The requester can no longer add this task, so the request expired. Nothing was linked.');
    setPending(null);
  };
  const dialog = pending ? DIALOG[pending.kind] : null;
  const box = { gap: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 };

  return <View style={{ ...box, backgroundColor: colors.surface }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Discussion source requests</Text>
    <Text style={{ color: colors.secondaryText }}>Members ask before linking someone else’s discussion to a project task.</Text>
    {error ? <><Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
      <SourceButton label="Reload" onPress={() => void requests.load()} /></> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{notice}</Text> : null}
    {!data && !error ? <ActivityIndicator accessibilityLabel="Loading source requests" /> : null}
    {data?.incoming.length ? <>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Asked about your discussions</Text>
      {data.incoming.map((request) => <View key={request.id} style={box}>
        <Text style={{ color: colors.text }}><Text style={{ fontWeight: '700' }}>{request.requesterName}</Text> wants to add the task “{request.title}” to a private project.</Text>
        {request.description ? <Text style={{ color: colors.secondaryText }}>{request.description}</Text> : null}
        {request.postExcerpt ? <Text style={{ color: colors.secondaryText }}>Your discussion: “{request.postExcerpt}”</Text> : null}
        <Text style={{ color: colors.text, fontWeight: '600' }}>{SOURCE_REQUEST_STATUS[request.status]}</Text>
        {request.status === 'pending' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <SourceButton label="Allow" disabled={isWorking} onPress={() => setPending({ kind: 'accept', request })} />
          <SourceButton label="Decline" disabled={isWorking} onPress={() => setPending({ kind: 'decline', request })} />
        </View> : request.status === 'accepted' ? <SourceButton label="Remove link" disabled={isWorking} onPress={() => setPending({ kind: 'revoke', request })} /> : null}
      </View>)}
    </> : null}
    {data?.outgoing.length ? <>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Your requests</Text>
      {data.outgoing.map((request) => <View key={request.id} style={box}>
        <Text style={{ color: colors.text, fontWeight: '600' }}>{request.title}</Text>
        <Text style={{ color: colors.secondaryText }}>{SOURCE_REQUEST_STATUS[request.status]}</Text>
        {request.status === 'pending' ? <SourceButton label="Withdraw" disabled={isWorking} onPress={() => setPending({ kind: 'withdraw', request })} /> : null}
        {request.projectId && request.taskId ? <SourceButton label="Open task"
          onPress={() => router.push({ pathname: '/projectManagement/[id]', params: { id: request.projectId ?? '', task: request.taskId ?? '' } })} /> : null}
      </View>)}
    </> : null}
    <CustomModal visible={dialog !== null} type={dialog?.type ?? 'info'} title={dialog?.title ?? ''} message={dialog?.message ?? ''}
      confirmText={dialog?.confirm} cancelText="Cancel" isLoading={isWorking} onClose={() => setPending(null)} onConfirm={() => void handleConfirm()} />
  </View>;
}
