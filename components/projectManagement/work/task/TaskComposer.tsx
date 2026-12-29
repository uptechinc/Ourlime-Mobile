import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SendHorizontal, X } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { PROJECT_ACTION_GREEN, PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectService } from '@/lib/services/ProjectService';
import { projectWorkErrorMessage } from '@/lib/services/ProjectWorkService';
import type { Comment, TeamMember } from '@/lib/types/project';

type TaskComposerProps = {
  projectId: string;
  taskId: string;
  members: readonly TeamMember[];
  /** Kept by the task screen, so switching tabs does not lose what was typed. */
  draft: string;
  onChangeDraft: (text: string) => void;
  /** The person's own comment being changed; null for a new one. */
  editing: Comment | null;
  onStopEditing: () => void;
  onSaved: () => void;
};
const SUGGESTION_LIMIT = 5;

/** The comment box. "@" suggests people; only names still in the text when it is sent are told. */
export default function TaskComposer({ projectId, taskId, members, draft: newComment, onChangeDraft, editing, onStopEditing, onSaved }: TaskComposerProps) {
  const { colors } = useAppTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const joined = useMemo(() => members.filter((member) => member.isOwner || member.membershipStatus !== 'pending'), [members]);
  const lastAt = newComment.lastIndexOf('@');
  const mentionQuery = lastAt < 0 || (lastAt > 0 && !/\s/.test(newComment[lastAt - 1])) || newComment.slice(lastAt).includes(' ') ? null : newComment.slice(lastAt + 1).toLowerCase();
  const suggestions = mentionQuery === null ? [] : joined.filter((member) => member.name.toLowerCase().includes(mentionQuery) || (member.userName ?? '').toLowerCase().startsWith(mentionQuery)).slice(0, SUGGESTION_LIMIT);

  const handleSend = async (): Promise<void> => {
    if (busy) return;
    const content = newComment.trim();
    if (!content) return;
    setBusy('comment');
    try {
      if (editing) await projectService.editComment(projectId, taskId, editing.id, content);
      else await projectService.addComment(projectId, taskId, content, joined.filter((member) => content.includes(`@${member.name}`)).map((member) => member.id));
      onChangeDraft('');
      onStopEditing();
      onSaved();
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, 'Your comment was not saved. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={[styles.box, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
      {suggestions.map((member) => (
        <Pressable key={member.id} accessibilityRole="button" accessibilityLabel={`Mention ${member.name}`} onPress={() => onChangeDraft(`${newComment.slice(0, lastAt)}@${member.name} `)} android_ripple={PROJECT_RIPPLE} style={styles.suggestion}>
          <UserAvatar userId={member.id} profileImage={member.avatar} firstName={member.name} size={24} />
          <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 15 }}>{member.name}</Text>
        </Pressable>
      ))}
      {editing ? (
        <View style={styles.editing}>
          <Text style={{ flex: 1, color: colors.mutedText, fontSize: 13, fontWeight: '600' }}>Changing your comment</Text>
          <ProjectIconButton size={44} accessibilityLabel="Stop changing the comment" onPress={() => { onChangeDraft(''); onStopEditing(); }}><X size={18} color={colors.icon} /></ProjectIconButton>
        </View>
      ) : null}
      <View style={styles.row}>
        <TextInput value={newComment} onChangeText={onChangeDraft} multiline maxLength={5000} placeholder="Comment, or @ someone" placeholderTextColor={colors.mutedText} accessibilityLabel="Comment" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
        <Pressable accessibilityRole="button" accessibilityLabel={editing ? 'Save comment' : 'Add comment'} accessibilityState={{ disabled: busy !== null || !newComment.trim(), busy: busy !== null }} disabled={busy !== null || !newComment.trim()} onPress={() => void handleSend()} style={[styles.send, { opacity: busy === null && !newComment.trim() ? 0.5 : 1 }]}>
          {busy ? <ActivityIndicator size="small" color="#ffffff" /> : <SendHorizontal size={20} color="#ffffff" />}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderTopWidth: StyleSheet.hairlineWidth },
  suggestion: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  editing: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  input: { flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 16, borderWidth: 1, fontSize: 16, textAlignVertical: 'top' },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: PROJECT_ACTION_GREEN },
});
