import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { Archive, ArchiveRestore, Download, StopCircle } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import CustomModal from '@/components/ui/CustomModal';
import { pollVoteErrorMessage, pollVoteService } from '@/lib/services/PollVoteService';
import type { PollAction, PollKind, PollLifecycle } from '@/lib/types/polls';

type PollManageActionsProps = {
  kind: PollKind;
  pollId: string;
  lifecycle: PollLifecycle;
  canManage: boolean;
  canExport: boolean;
  onChanged: (lifecycle: PollLifecycle) => void;
};

const CONFIRM: Record<PollAction, { title: string; message: string; confirm: string }> = {
  close: { title: 'Close this poll now?', message: 'Voting stops for everyone and results are released to people who can see them.', confirm: 'Close poll' },
  archive: { title: 'Archive this poll?', message: 'It moves to the archive. Votes and results are kept.', confirm: 'Archive' },
  unarchive: { title: 'Restore this poll?', message: 'It returns to the list as a closed poll.', confirm: 'Restore' },
};

/** Close now, archive, restore and export CSV for a poll's creator and staff (same actions as the website). */
export default function PollManageActions({ kind, pollId, lifecycle, canManage, canExport, onChanged }: PollManageActionsProps) {
  const { colors } = useAppTheme();
  const [pending, setPending] = useState<PollAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  if (!canManage && !canExport) return null;

  const run = async (action: PollAction) => {
    setPending(null);
    setBusy(true);
    try {
      onChanged(await pollVoteService.manage(kind, pollId, action));
    } catch (error: unknown) {
      setFeedback(pollVoteErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    setBusy(true);
    try {
      await pollVoteService.exportResults(kind, pollId);
    } catch (error: unknown) {
      setFeedback(pollVoteErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const button = (label: string, icon: ReactNode, onPress: () => void) => (
    <TouchableOpacity key={label} onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
      {icon}
      <Text style={{ color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 }}>
      {canManage && (lifecycle === 'open' || lifecycle === 'scheduled') ? button('Close now', <StopCircle size={14} color={colors.icon} />, () => setPending('close')) : null}
      {canManage && lifecycle === 'closed' ? button('Archive', <Archive size={14} color={colors.icon} />, () => setPending('archive')) : null}
      {canManage && lifecycle === 'archived' ? button('Restore', <ArchiveRestore size={14} color={colors.icon} />, () => setPending('unarchive')) : null}
      {canExport ? button('Export CSV', <Download size={14} color={colors.icon} />, () => void exportCsv()) : null}
      {busy ? <ActivityIndicator size="small" color={colors.accent} /> : null}
      <CustomModal
        visible={pending !== null}
        title={pending ? CONFIRM[pending].title : ''}
        message={pending ? CONFIRM[pending].message : ''}
        type="warning"
        confirmText={pending ? CONFIRM[pending].confirm : 'OK'}
        cancelText="Cancel"
        onCancel={() => setPending(null)}
        onConfirm={() => { if (pending) void run(pending); }}
        onClose={() => setPending(null)}
      />
      <CustomModal visible={Boolean(feedback)} title="Poll" message={feedback ?? ''} type="error" onClose={() => setFeedback(null)} />
    </View>
  );
}
