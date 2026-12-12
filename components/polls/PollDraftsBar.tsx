import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { FileText, Save, Trash2 } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import CustomModal from '@/components/ui/CustomModal';
import { pollDraftService } from '@/lib/services/PollDraftService';
import type { PollDraft, PollKind } from '@/lib/types/polls';

type PollDraftsBarProps = {
  uid: string | null;
  kind: PollKind;
  communityId?: string;
  /** The draft being edited (null: not saved yet). */
  draftId: string | null;
  onDraftIdChange: (draftId: string | null) => void;
  /** The current form as a draft (id and updatedAt are added on save). */
  buildDraft: () => Omit<PollDraft, 'id' | 'updatedAt'>;
  onResume: (draft: PollDraft) => void;
};

/**
 * Save the poll being written as a draft, and resume or delete earlier drafts. Drafts live in users/{uid}/pollDrafts
 * and are shared with the website's poll creator.
 */
export default function PollDraftsBar({ uid, kind, communityId = '', draftId, onDraftIdChange, buildDraft, onResume }: PollDraftsBarProps) {
  const { colors } = useAppTheme();
  const [drafts, setDrafts] = useState<PollDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ title: string; message: string; type: 'success' | 'error' } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PollDraft | null>(null);

  const refresh = useCallback(async () => {
    if (!uid) return;
    try {
      setDrafts(await pollDraftService.list(uid, kind, communityId));
    } catch (error: unknown) {
      console.error('[PollDraftsBar.refresh] Error:', error);
    }
  }, [uid, kind, communityId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const save = async () => {
    if (!uid) return setNotice({ title: 'Sign in required', message: 'Sign in to save a draft.', type: 'error' });
    setBusy(true);
    try {
      onDraftIdChange(await pollDraftService.save(uid, buildDraft(), draftId));
      await refresh();
      setNotice({ title: 'Draft saved', message: 'Resume it here or on the website.', type: 'success' });
    } catch (error: unknown) {
      console.error('[PollDraftsBar.save] Error:', error);
      setNotice({ title: 'Draft not saved', message: 'The draft could not be saved. Try again.', type: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (draft: PollDraft) => {
    setPendingDelete(null);
    if (!uid) return;
    try {
      await pollDraftService.remove(uid, draft.id);
      if (draft.id === draftId) onDraftIdChange(null);
      setDrafts((current) => current.filter((item) => item.id !== draft.id));
    } catch (error: unknown) {
      console.error('[PollDraftsBar.remove] Error:', error);
      setNotice({ title: 'Draft not deleted', message: 'The draft could not be deleted. Try again.', type: 'error' });
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <FileText size={16} color={colors.accent} />
        <Text style={{ flex: 1, marginLeft: 6, color: colors.secondaryText, fontWeight: '800' }}>Drafts{drafts.length ? ` (${drafts.length})` : ''}</Text>
        <TouchableOpacity onPress={() => void save()} disabled={busy} accessibilityRole="button" accessibilityLabel="Save poll as draft"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          {busy ? <ActivityIndicator size="small" color={colors.accent} /> : <Save size={14} color={colors.icon} />}
          <Text style={{ color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>Save draft</Text>
        </TouchableOpacity>
      </View>
      {drafts.slice(0, 5).map((draft) => (
        <View key={draft.id} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: draft.id === draftId ? colors.accent : colors.border, backgroundColor: colors.surface }}>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => { onDraftIdChange(draft.id); onResume(draft); }} accessibilityRole="button" accessibilityLabel={`Resume draft ${draft.question || 'Untitled draft'}`}>
            <Text numberOfLines={1} style={{ color: colors.text, fontWeight: draft.id === draftId ? '800' : '600' }}>{draft.question || 'Untitled draft'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setPendingDelete(draft)} accessibilityRole="button" accessibilityLabel={`Delete draft ${draft.question || 'Untitled draft'}`} hitSlop={8} style={{ paddingLeft: 10 }}>
            <Trash2 size={15} color={colors.destructive} />
          </TouchableOpacity>
        </View>
      ))}
      <CustomModal
        visible={pendingDelete !== null}
        type="danger"
        title="Delete this draft?"
        message="It is removed on the app and the website."
        confirmText="Delete"
        cancelText="Cancel"
        onConfirm={() => { if (pendingDelete) void remove(pendingDelete); }}
        onCancel={() => setPendingDelete(null)}
        onClose={() => setPendingDelete(null)}
      />
      <CustomModal visible={notice !== null} type={notice?.type ?? 'info'} title={notice?.title ?? ''} message={notice?.message ?? ''} onClose={() => setNotice(null)} />
    </View>
  );
}
