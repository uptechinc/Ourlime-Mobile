import { useState } from 'react';
import { Text, View } from 'react-native';
import { Lock, MessageCircle, Pin } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import { useWorkspaceResource } from '@/lib/hooks/useCommunityWorkspace';
import type { CommunityThread, CommunityThreadDetail } from '@/lib/types/communityWorkspace';
import { formatWorkspaceDate, useWorkspaceConfirm, WorkspaceButton, WorkspaceCard, WorkspaceInput, WorkspaceItem, WorkspaceSheet, WorkspaceStatus } from './WorkspaceParts';

type Props = { communityId: string; title: string; currentUserId: string; canCreate: boolean; canReply: boolean; canModerate: boolean };

/** Discussion threads: topics with replies; staff pin, lock and remove. */
export default function CommunityDiscussionsWorkspace({ communityId, title, currentUserId, canCreate, canReply, canModerate }: Props) {
  const { colors } = useAppTheme();
  const threads = useWorkspaceResource(() => communityWorkspaceService.call({ action: 'listThreads', communityId }), [communityId]);
  const [draft, setDraft] = useState<{ title: string; body: string } | null>(null);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const items = threads.data?.items ?? [];

  const create = () => draft && threads.run(async () => {
    await communityWorkspaceService.call({ action: 'createThread', communityId, title: draft.title, body: draft.body });
    setDraft(null);
  });

  const loadMore = () => threads.data?.nextCursor && threads.run(async () => {
    const page = await communityWorkspaceService.call({ action: 'listThreads', communityId, cursor: threads.data?.nextCursor });
    threads.setData({ items: [...items, ...page.items], nextCursor: page.nextCursor });
  }, false);

  return (
    <WorkspaceCard title={title} description="Conversations organised by topic."
      action={canCreate ? <WorkspaceButton variant="primary" label="Start a discussion" onPress={() => setDraft({ title: '', body: '' })} /> : null}>
      <WorkspaceStatus isLoading={threads.isLoading && !threads.data} error={threads.error} onRetry={() => void threads.reload()} empty={threads.data && !items.length ? 'No discussions yet. Start the first one.' : null} />
      {items.map((thread) => (
        <WorkspaceItem key={thread.id} onPress={() => setOpenThreadId(thread.id)} accessibilityLabel={`Open discussion ${thread.title}`}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {thread.pinned ? <Pin size={14} color={colors.accent} accessibilityLabel="Pinned" /> : null}
            {thread.locked ? <Lock size={14} color={colors.mutedText} accessibilityLabel="Locked" /> : null}
            <Text style={{ flex: 1, color: colors.text, fontWeight: '800', fontSize: 16 }}>{thread.title}</Text>
          </View>
          <Text numberOfLines={2} style={{ color: colors.secondaryText }}>{thread.body}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <MessageCircle size={13} color={colors.mutedText} />
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{thread.replyCount} {thread.replyCount === 1 ? 'reply' : 'replies'} · {thread.authorName} · {formatWorkspaceDate(thread.lastActivityAt ?? thread.createdAt, true)}</Text>
          </View>
        </WorkspaceItem>
      ))}
      {threads.data?.nextCursor ? <WorkspaceButton label="Show more discussions" disabled={threads.isWorking} onPress={() => void loadMore()} /> : null}

      <WorkspaceSheet visible={Boolean(draft)} title="Start a discussion" onClose={() => setDraft(null)} primaryLabel="Post" onPrimary={() => void create()}
        primaryDisabled={!draft?.title.trim() || !draft.body.trim()} isWorking={threads.isWorking} error={draft ? threads.error : null}>
        {draft ? <>
          <WorkspaceInput label="Topic" value={draft.title} maxLength={150} onChangeText={(value) => setDraft({ ...draft, title: value })} />
          <WorkspaceInput label="What would you like to discuss?" value={draft.body} maxLength={5000} multiline onChangeText={(value) => setDraft({ ...draft, body: value })} />
        </> : null}
      </WorkspaceSheet>

      {openThreadId ? (
        <ThreadSheet communityId={communityId} threadId={openThreadId} currentUserId={currentUserId} canReply={canReply} canModerate={canModerate}
          onClose={() => setOpenThreadId(null)} onChanged={() => void threads.reload()} />
      ) : null}
    </WorkspaceCard>
  );
}

type ThreadSheetProps = { communityId: string; threadId: string; currentUserId: string; canReply: boolean; canModerate: boolean; onClose: () => void; onChanged: () => void };

function ThreadSheet({ communityId, threadId, currentUserId, canReply, canModerate, onClose, onChanged }: ThreadSheetProps) {
  const { colors } = useAppTheme();
  const detail = useWorkspaceResource<CommunityThreadDetail>(() => communityWorkspaceService.call({ action: 'getThread', communityId, threadId }), [communityId, threadId]);
  const [reply, setReply] = useState('');
  const { confirm, modal } = useWorkspaceConfirm();
  const thread: CommunityThread | undefined = detail.data?.thread;
  const replies = detail.data?.replies.items ?? [];
  const canDelete = canModerate || (Boolean(currentUserId) && thread?.authorId === currentUserId);

  const send = () => detail.run(async () => {
    await communityWorkspaceService.call({ action: 'replyThread', communityId, threadId, body: reply });
    setReply('');
    onChanged();
  });
  const moderate = (operation: 'pin' | 'unpin' | 'lock' | 'unlock') => detail.run(async () => {
    await communityWorkspaceService.call({ action: 'moderateThread', communityId, threadId, operation });
    onChanged();
  });
  const loadMore = () => detail.data?.replies.nextCursor && detail.run(async () => {
    const next = await communityWorkspaceService.call({ action: 'getThread', communityId, threadId, cursor: detail.data?.replies.nextCursor });
    if (detail.data) detail.setData({ thread: next.thread, replies: { items: [...replies, ...next.replies.items], nextCursor: next.replies.nextCursor } });
  }, false);

  return (
    <WorkspaceSheet visible title={thread?.title ?? 'Discussion'} onClose={onClose} error={detail.error}>
      <WorkspaceStatus isLoading={detail.isLoading && !detail.data} error={null} />
      {thread ? <>
        <Text style={{ color: colors.secondaryText, lineHeight: 21 }}>{thread.body}</Text>
        <Text style={{ color: colors.mutedText, fontSize: 12 }}>{thread.authorName} · {formatWorkspaceDate(thread.createdAt, true)}</Text>
        {canDelete ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {canModerate ? <WorkspaceButton label={thread.pinned ? 'Unpin' : 'Pin'} disabled={detail.isWorking} onPress={() => void moderate(thread.pinned ? 'unpin' : 'pin')} /> : null}
            {canModerate ? <WorkspaceButton label={thread.locked ? 'Unlock' : 'Lock replies'} disabled={detail.isWorking} onPress={() => void moderate(thread.locked ? 'unlock' : 'lock')} /> : null}
            <WorkspaceButton variant="danger" label="Delete" onPress={() => confirm({
              title: 'Delete this discussion?', message: 'The topic and every reply will be removed.', confirmText: 'Delete',
              doneTitle: 'Discussion deleted', doneMessage: 'The discussion has been removed.',
              onConfirm: async () => {
                const ok = await detail.run(() => communityWorkspaceService.call({ action: 'moderateThread', communityId, threadId, operation: 'delete' }), false);
                if (ok) { onChanged(); onClose(); }
                return ok;
              },
            })} />
          </View>
        ) : null}
        <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', marginTop: 6 }}>Replies</Text>
        {!replies.length ? <Text style={{ color: colors.mutedText }}>No replies yet.</Text> : null}
        {replies.map((item) => (
          <View key={item.id} style={{ gap: 4, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{item.authorName}</Text>
            <Text style={{ color: colors.secondaryText, lineHeight: 20 }}>{item.body}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{formatWorkspaceDate(item.createdAt, true)}</Text>
          </View>
        ))}
        {detail.data?.replies.nextCursor ? <WorkspaceButton label="Show more replies" disabled={detail.isWorking} onPress={() => void loadMore()} /> : null}
        {thread.locked ? <Text style={{ color: colors.mutedText }}>{canReply && canModerate ? 'This discussion is locked. Only moderators can reply.' : 'This discussion is locked.'}</Text> : null}
        {canReply && (!thread.locked || canModerate) ? <>
          <WorkspaceInput label="Your reply" value={reply} maxLength={3000} multiline onChangeText={setReply} />
          <WorkspaceButton variant="primary" label="Reply" disabled={!reply.trim() || detail.isWorking} onPress={() => void send()} />
        </> : null}
      </> : null}
      {modal}
    </WorkspaceSheet>
  );
}
