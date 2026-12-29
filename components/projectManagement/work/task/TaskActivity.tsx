import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { MessageCircle, MoreHorizontal, Pencil, Trash2 } from 'lucide-react-native';
import { toast } from 'sonner-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { ProjectButton, ProjectEmptyState, ProjectIconButton, ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import TaskComposer from '@/components/projectManagement/work/task/TaskComposer';
import CustomModal from '@/components/ui/CustomModal';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectTaskThread } from '@/lib/hooks/useProjectTaskThread';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectQuickDateRules } from '@/lib/services/ProjectQuickDateRules';
import { projectService } from '@/lib/services/ProjectService';
import { projectTaskActivityRules, type TaskActivityItem } from '@/lib/services/ProjectTaskActivityRules';
import { projectWorkErrorMessage } from '@/lib/services/ProjectWorkService';
import type { Comment, Milestone, Task, TaskAuditLogEntry, TeamMember } from '@/lib/types/project';

type TaskActivityProps = {
  projectId: string;
  task: Task;
  members: readonly TeamMember[];
  memberById: ReadonlyMap<string, TeamMember>;
  milestones: readonly Milestone[];
  currentUserId: string;
  canComment: boolean;
  draft: string;
  onChangeDraft: (text: string) => void;
  /** The comment the draft changes; kept with the draft, or its text would be sent as a new comment. */
  editing: Comment | null;
  onChangeEditing: (comment: Comment | null) => void;
};
const NO_COMMENTS: Comment[] = [];
const NO_HISTORY: TaskAuditLogEntry[] = [];

/** The spaces do not break, so a long line moves the whole time to the next row. */
const timeOf = (value: string): string => { const at = Date.parse(value); return Number.isFinite(at) ? projectQuickDateRules.timeLabel(at).replace(/\s/g, '\u00a0') : ''; };

/** Comments and changes in one list, newest at the bottom above the comment box. */
export default function TaskActivity({ projectId, task, members, memberById, milestones, currentUserId, canComment, draft, onChangeDraft, editing, onChangeEditing }: TaskActivityProps) {
  const { colors } = useAppTheme();
  const comments = useProjectTaskThread<Comment>('comments', projectId, task.id, task.comments.length > 0 ? task.comments : NO_COMMENTS, true);
  const history = useProjectTaskThread<TaskAuditLogEntry>('audit', projectId, task.id, task.auditLog ?? NO_HISTORY, true);
  const [selected, setSelected] = useState<Comment | null>(null);
  const [deleting, setDeleting] = useState<Comment | null>(null);
  const items = useMemo(() => projectTaskActivityRules.merge(comments, history), [comments, history]);
  const isLoading = comments.loading || history.loading;
  const error = comments.error || history.error;

  const handleOlder = (): void => {
    const next = projectTaskActivityRules.behind(comments, history);
    if (next.comments) comments.loadMore();
    if (next.history) history.loadMore();
  };
  const handleRetry = (): void => { comments.refresh(); history.refresh(); };
  const handleDelete = async (): Promise<void> => {
    const comment = deleting;
    setDeleting(null);
    if (!comment) return;
    try {
      await projectService.deleteComment(projectId, task.id, comment.id);
      comments.refresh();
    } catch (cause: unknown) {
      toast.error(projectWorkErrorMessage(cause, 'The comment was not deleted. Try again.'));
    }
  };

  const renderComment = (comment: Comment) => {
    const authorId = comment.userId || comment.author;
    const author = memberById.get(authorId);
    const isMine = authorId === currentUserId;
    const name = isMine ? 'You' : comment.authorName || author?.name || 'Member';
    return (
      <View style={[styles.comment, isMine && canComment ? styles.withMenu : null]}>
        <UserAvatar userId={authorId} profileImage={comment.avatar || author?.avatar} firstName={comment.authorName || author?.name} size={32} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>{name}<Text style={{ color: colors.mutedText, fontSize: 12, fontWeight: '400' }}>{`  ${timeOf(comment.timestamp)}${comment.editedAt ? ', edited' : ''}`}</Text></Text>
          <Text selectable style={{ color: colors.text, fontSize: 15, lineHeight: 21 }}>{withMentions(comment.content, members, colors.accentText)}</Text>
        </View>
        {isMine && canComment ? <ProjectIconButton size={44} accessibilityLabel="Change or delete your comment" onPress={() => setSelected(comment)}><MoreHorizontal size={18} color={colors.icon} /></ProjectIconButton> : null}
      </View>
    );
  };
  const renderItem = ({ item }: { item: TaskActivityItem }) => {
    if (item.kind === 'comment') return renderComment(item.comment);
    const { entry, count } = item;
    const person = (userId: string): string => (userId === currentUserId ? 'You' : memberById.get(userId)?.name ?? 'Someone');
    const text = projectTaskActivityRules.text(entry, count, { person, milestone: (id) => milestones.find((milestone) => milestone.id === id)?.name ?? '', day: (day) => projectInsightRules.shortDate(day) });
    return <Text style={[styles.change, { color: colors.mutedText }]}>{`${person(entry.userId)} ${text}  ${timeOf(entry.timestamp)}`}</Text>;
  };

  const header = error ? (
    <View style={styles.notice}><Text accessibilityRole="alert" style={{ flex: 1, color: colors.destructiveText, fontSize: 14 }}>Some activity could not be loaded.</Text><ProjectButton label="Retry" variant="secondary" isCompact onPress={handleRetry} /></View>
  ) : comments.hasMore || history.hasMore ? <ProjectButton label="Show older" variant="secondary" isCompact isBusy={isLoading} onPress={handleOlder} style={{ alignSelf: 'center', marginBottom: 8 }} /> : null;

  return (
    <View style={{ flex: 1 }}>
      {items.length === 0 && isLoading ? <ActivitySkeleton /> : (
        <FlashList
          data={items}
          renderItem={renderItem}
          keyExtractor={(item) => `${item.kind}:${item.id}`}
          getItemType={(item) => item.kind}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingVertical: 12 }}
          maintainVisibleContentPosition={{ startRenderingFromBottom: true, autoscrollToBottomThreshold: 0.2 }}
          ListHeaderComponent={header}
          ListEmptyComponent={error ? null : <ProjectEmptyState icon={<MessageCircle size={28} color={colors.mutedText} />} title="No comments yet" />}
        />
      )}
      {canComment ? <TaskComposer projectId={projectId} taskId={task.id} members={members} draft={draft} onChangeDraft={onChangeDraft} editing={editing} onStopEditing={() => onChangeEditing(null)} onSaved={comments.refresh} /> : null}
      <ProjectActionSheet visible={selected !== null} title="Your comment" onClose={() => setSelected(null)}>
        <ProjectSheetRow label="Change" icon={<Pencil size={18} color={colors.icon} />} onPress={() => { if (selected) { onChangeEditing(selected); onChangeDraft(selected.content); } setSelected(null); }} />
        <ProjectSheetRow label="Delete" tone="danger" icon={<Trash2 size={18} color={colors.destructiveText} />} onPress={() => { setDeleting(selected); setSelected(null); }} />
      </ProjectActionSheet>
      <CustomModal visible={deleting !== null} type="danger" title="Delete this comment?" message="It will be removed for everyone in the project." confirmText="Delete" cancelText="Cancel" onConfirm={() => void handleDelete()} onClose={() => setDeleting(null)} />
    </View>
  );
}

/** Member names after "@" stand out; anything else stays plain. */
function withMentions(content: string, members: readonly TeamMember[], color: string) {
  const names = members.map((member) => member.name).filter(Boolean).sort((first, second) => second.length - first.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (names.length === 0 || !content.includes('@')) return content;
  const pattern = new RegExp(`(@(?:${names.join('|')}))`, 'g');
  return content.split(pattern).map((part, index) => (index % 2 === 1 ? <Text key={index} style={{ color, fontWeight: '700' }}>{part}</Text> : part));
}

function ActivitySkeleton() {
  const { colors } = useAppTheme();
  return (
    <View accessible accessibilityLabel="Loading activity" style={{ flex: 1, paddingVertical: 12 }}>
      {[0.9, 0.6, 0.75].map((width) => (
        <View key={width} style={styles.comment}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.control }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ width: 120, height: 14, borderRadius: 4, backgroundColor: colors.control }} />
            <View style={{ width: `${width * 100}%`, height: 14, borderRadius: 4, backgroundColor: colors.control }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  comment: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  withMenu: { paddingRight: 4 },
  change: { fontSize: 13, lineHeight: 18, paddingLeft: 60, paddingRight: 16, paddingVertical: 4 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
});
