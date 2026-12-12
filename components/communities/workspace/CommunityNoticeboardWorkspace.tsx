import { useState } from 'react';
import { Text, View } from 'react-native';
import { Pin } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceErrorMessage, communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import { useWorkspaceResource } from '@/lib/hooks/useCommunityWorkspace';
import DateTimeField from '@/components/ui/DateTimeField';
import {
  COMMUNITY_NOTICE_CATEGORIES,
  COMMUNITY_NOTICE_CATEGORY_LABELS,
  type CommunityAcknowledgement,
  type CommunityNotice,
  type CommunityNoticeInput,
} from '@/lib/types/communityWorkspace';
import { formatWorkspaceDate, useWorkspaceConfirm, WorkspaceBadge, WorkspaceButton, WorkspaceCard, WorkspaceChoice, WorkspaceInput, WorkspaceItem, WorkspaceSheet, WorkspaceStatus, WorkspaceToggle } from './WorkspaceParts';

type Props = { communityId: string; title: string; currentUserId: string; canCreate: boolean; canAcknowledge: boolean; canViewAcknowledgements: boolean };

const EMPTY_NOTICE: CommunityNoticeInput = { title: '', body: '', category: 'announcement', pinned: false, requiresAck: false, notifyMembers: true, expiresAt: null };

/** Noticeboard: staff post notices; members acknowledge the ones that ask for it; staff see who acknowledged. */
export default function CommunityNoticeboardWorkspace({ communityId, title, currentUserId, canCreate, canAcknowledge, canViewAcknowledgements }: Props) {
  const { colors } = useAppTheme();
  const notices = useWorkspaceResource(() => communityWorkspaceService.call({ action: 'listNotices', communityId }), [communityId]);
  const [draft, setDraft] = useState<CommunityNoticeInput | null>(null);
  const [acks, setAcks] = useState<{ notice: CommunityNotice; items: CommunityAcknowledgement[]; nextCursor: string | null } | null>(null);
  const [moreCursor, setMoreCursor] = useState<string | null | undefined>(undefined);
  const { confirm, modal } = useWorkspaceConfirm();
  const items = notices.data?.items ?? [];
  const cursor = moreCursor === undefined ? notices.data?.nextCursor ?? null : moreCursor;

  const loadMore = () => cursor && notices.run(async () => {
    const page = await communityWorkspaceService.call({ action: 'listNotices', communityId, cursor });
    notices.setData({ items: [...items, ...page.items], nextCursor: page.nextCursor });
    setMoreCursor(page.nextCursor);
  }, false);

  const publish = () => draft && notices.run(async () => {
    await communityWorkspaceService.call({ action: 'createNotice', communityId, notice: draft });
    setDraft(null);
    setMoreCursor(undefined);
  });

  const acknowledge = (notice: CommunityNotice) => notices.run(async () => {
    const result = await communityWorkspaceService.call({ action: 'acknowledgeNotice', communityId, noticeId: notice.id });
    notices.setData({ items: items.map((item) => item.id === notice.id ? { ...item, acknowledged: true, ackCount: result.ackCount } : item), nextCursor: notices.data?.nextCursor ?? null });
  }, false);

  const openAcks = async (notice: CommunityNotice, after: string | null = null) => {
    try {
      const page = await communityWorkspaceService.call({ action: 'listAcknowledgements', communityId, noticeId: notice.id, cursor: after });
      setAcks((current) => ({ notice, items: after && current ? [...current.items, ...page.items] : page.items, nextCursor: page.nextCursor }));
    } catch (error: unknown) {
      notices.setError(communityWorkspaceErrorMessage(error));
    }
  };

  return (
    <WorkspaceCard title={title} description="Announcements from the people who run this Community."
      action={canCreate ? <WorkspaceButton variant="primary" label="Post a notice" onPress={() => setDraft({ ...EMPTY_NOTICE })} /> : null}>
      <WorkspaceStatus isLoading={notices.isLoading && !notices.data} error={notices.error} onRetry={() => void notices.reload()} empty={notices.data && !items.length ? 'No notices yet.' : null} />
      {items.map((notice) => (
        <WorkspaceItem key={notice.id}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {notice.pinned ? <Pin size={14} color={colors.accent} accessibilityLabel="Pinned" /> : null}
            <WorkspaceBadge label={COMMUNITY_NOTICE_CATEGORY_LABELS[notice.category]} tone={notice.category === 'urgent' ? 'red' : notice.category === 'deadline' ? 'amber' : 'green'} />
            {notice.expiresAt ? <WorkspaceBadge label={`Until ${formatWorkspaceDate(notice.expiresAt, true)}`} tone="amber" /> : null}
          </View>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{notice.title}</Text>
          <Text style={{ color: colors.secondaryText, lineHeight: 20 }}>{notice.body}</Text>
          <Text style={{ color: colors.mutedText, fontSize: 12 }}>{notice.authorName} · {formatWorkspaceDate(notice.createdAt, true)}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {notice.requiresAck && canAcknowledge && notice.authorId !== currentUserId ? (
              notice.acknowledged ? <WorkspaceBadge label="You acknowledged this" tone="green" />
                : <WorkspaceButton variant="primary" label="Acknowledge" disabled={notices.isWorking} onPress={() => void acknowledge(notice)} />
            ) : null}
            {notice.requiresAck && canViewAcknowledgements ? <WorkspaceButton label={`${notice.ackCount} acknowledged`} onPress={() => void openAcks(notice)} /> : null}
            {canCreate ? <WorkspaceButton variant="danger" label="Remove" onPress={() => confirm({
              title: 'Remove this notice?', message: `"${notice.title}" and its acknowledgements will be removed.`, confirmText: 'Remove',
              doneTitle: 'Notice removed', doneMessage: 'The notice is no longer on the noticeboard.',
              onConfirm: () => notices.run(() => communityWorkspaceService.call({ action: 'deleteNotice', communityId, noticeId: notice.id })),
            })} /> : null}
          </View>
        </WorkspaceItem>
      ))}
      {cursor ? <WorkspaceButton label="Show older notices" disabled={notices.isWorking} onPress={() => void loadMore()} /> : null}

      <WorkspaceSheet visible={Boolean(draft)} title="Post a notice" onClose={() => setDraft(null)} primaryLabel="Post" onPrimary={() => void publish()}
        primaryDisabled={!draft?.title.trim() || !draft.body.trim()} isWorking={notices.isWorking} error={draft ? notices.error : null}>
        {draft ? <>
          <WorkspaceInput label="Title" value={draft.title} maxLength={120} onChangeText={(value) => setDraft({ ...draft, title: value })} />
          <WorkspaceInput label="Message" value={draft.body} maxLength={4000} multiline onChangeText={(value) => setDraft({ ...draft, body: value })} />
          <WorkspaceChoice label="Type" value={draft.category} onChange={(category) => setDraft({ ...draft, category })}
            options={COMMUNITY_NOTICE_CATEGORIES.map((category) => ({ value: category, label: COMMUNITY_NOTICE_CATEGORY_LABELS[category] }))} />
          <DateTimeField label="Deadline or end date (optional)" mode="datetime" placeholder="No deadline" minimumDate={new Date()}
            value={draft.expiresAt ? new Date(draft.expiresAt) : null} onChange={(date) => setDraft({ ...draft, expiresAt: date.toISOString() })} onClear={() => setDraft({ ...draft, expiresAt: null })} />
          <WorkspaceToggle label="Ask members to acknowledge" description="Members tap Acknowledge; you can see who did." value={draft.requiresAck} onValueChange={(requiresAck) => setDraft({ ...draft, requiresAck })} />
          <WorkspaceToggle label="Pin to the top" value={draft.pinned} onValueChange={(pinned) => setDraft({ ...draft, pinned })} />
          <WorkspaceToggle label="Notify members" description="Members who muted this Community are skipped." value={draft.notifyMembers} onValueChange={(notifyMembers) => setDraft({ ...draft, notifyMembers })} />
        </> : null}
      </WorkspaceSheet>

      <WorkspaceSheet visible={Boolean(acks)} title={acks ? `Acknowledged: ${acks.notice.title}` : ''} onClose={() => setAcks(null)}>
        {acks && !acks.items.length ? <Text style={{ color: colors.mutedText }}>Nobody has acknowledged this notice yet.</Text> : null}
        {acks?.items.map((ack) => (
          <View key={ack.userId} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{ack.name}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{formatWorkspaceDate(ack.acknowledgedAt, true)}</Text>
          </View>
        ))}
        {acks?.nextCursor ? <WorkspaceButton label="Show more" onPress={() => void openAcks(acks.notice, acks.nextCursor)} /> : null}
      </WorkspaceSheet>
      {modal}
    </WorkspaceCard>
  );
}
