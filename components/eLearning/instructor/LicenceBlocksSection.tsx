import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserX } from 'lucide-react-native';
import { Skeleton } from '@/components/ui/Skeleton';
import CustomModal from '@/components/ui/CustomModal';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { learningRecordsService, recordsErrorMessage } from '@/lib/services/LearningRecordsService';
import { teachingWorkflowService } from '@/lib/services/TeachingWorkflowService';
import { blockableLearners, blockDetail, mergeBlockPages, type LicenceBlock } from '@/lib/services/MediaLicenceBlockRules';
import type { RosterLearner } from '@/lib/types/course';

type LicenceBlocksSectionProps = { courseId: string };
type ListState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; blocks: LicenceBlock[]; nextCursor: string | null };
type RosterState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; learners: RosterLearner[]; truncated: boolean };
type Confirm = { kind: 'block'; learner: RosterLearner } | { kind: 'lift'; block: LicenceBlock };
type ConfirmStage = 'idle' | 'working' | 'done';

const formatDate = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

/**
 * Learners blocked from keeping this course's files offline (Round 3, flag mediaLicences; owner or administrator only).
 * Blocking revokes the learner's licences and stops new ones until lifted; it needs no licence to exist.
 */
export default function LicenceBlocksSection({ courseId }: LicenceBlocksSectionProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [state, setState] = useState<ListState>({ status: 'loading' });
  const [key, setKey] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [stage, setStage] = useState<ConfirmStage>('idle');
  const [result, setResult] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    learningRecordsService.licenceBlocks(courseId)
      .then((page) => { if (active) setState({ status: 'ready', blocks: page.blocks, nextCursor: page.nextCursor }); })
      .catch((error: unknown) => {
        console.error('[LicenceBlocksSection] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (active) setState({ status: 'error', message: recordsErrorMessage(error, 'Blocked learners could not load.') });
      });
    return () => { active = false; };
  }, [courseId, key]);

  const reload = useCallback(() => { setMoreError(null); setKey((value) => value + 1); }, []);
  const blocks = useMemo(() => (state.status === 'ready' ? state.blocks : []), [state]);

  const handleLoadMore = async (): Promise<void> => {
    if (state.status !== 'ready' || !state.nextCursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await learningRecordsService.licenceBlocks(courseId, state.nextCursor);
      setState((current) => current.status !== 'ready' ? current : { status: 'ready', blocks: mergeBlockPages(current.blocks, page.blocks), nextCursor: page.nextCursor });
    } catch (error: unknown) {
      console.error('[LicenceBlocksSection.loadMore] Error:', error instanceof Error ? error.message : 'Unknown error');
      setMoreError(recordsErrorMessage(error, 'More blocked learners could not load.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const openConfirm = (next: Confirm) => { setActionError(null); setStage('idle'); setConfirm(next); };

  const handleConfirm = async (): Promise<void> => {
    if (!confirm) return;
    if (stage === 'done') { closeConfirm(); return; }
    setStage('working');
    setActionError(null);
    try {
      if (confirm.kind === 'block') {
        const revoked = await learningRecordsService.blockLicenceLearner(courseId, confirm.learner.userId);
        setResult(`${confirm.learner.displayName} cannot keep this course's files offline until you lift the block. ${revoked} ${revoked === 1 ? 'licence was' : 'licences were'} revoked.`);
      } else {
        await learningRecordsService.liftLicenceBlock(courseId, confirm.block.userId);
        const liftedId = confirm.block.userId;
        setState((current) => current.status !== 'ready' ? current : { ...current, blocks: current.blocks.filter((entry) => entry.userId !== liftedId) });
        setResult(`${confirm.block.displayName} can ask for offline licences again. Licences revoked earlier stay revoked.`);
      }
      setStage('done');
    } catch (error: unknown) {
      console.error('[LicenceBlocksSection.confirm] Error:', error instanceof Error ? error.message : 'Unknown error');
      setActionError(recordsErrorMessage(error, confirm.kind === 'block' ? 'The learner could not be blocked.' : 'The block could not be lifted.'));
      setStage('idle');
    }
  };

  const closeConfirm = () => {
    if (stage === 'working') return;
    const blocked = stage === 'done' && confirm?.kind === 'block';
    setConfirm(null);
    setStage('idle');
    if (blocked) reload();
  };

  const confirmTitle = !confirm ? '' : stage === 'done'
    ? (confirm.kind === 'block' ? 'Done, learner blocked' : 'Done, block lifted')
    : confirm.kind === 'block' ? `Block ${confirm.learner.displayName} from offline files?` : `Lift the block for ${confirm.block.displayName}?`;
  const confirmMessage = !confirm ? '' : stage === 'done' ? result
    : stage === 'working' ? 'Please wait a moment.'
      : `${confirm.kind === 'block'
        ? 'Their licences for this course are revoked now and they cannot ask for new ones. They keep access to the course itself.'
        : 'They will be able to ask for offline licences for files you allow. Licences revoked earlier are not restored.'}${actionError ? `\n\n${actionError}` : ''}`;

  return (
    <View style={styles.box}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={styles.rowTitle}>Blocked learners</Text>
          <Text style={styles.muted}>A blocked learner&apos;s offline licences are revoked and they cannot ask for new ones in this course until you lift the block.</Text>
        </View>
      </View>
      <ELearningButton label="Block a learner" variant="secondary" icon={<UserX size={16} color={colors.icon} />} isDisabled={state.status !== 'ready'} onPress={() => setPicking(true)} />
      {state.status === 'loading' ? <Skeleton width="100%" height={44} borderRadius={12} /> : null}
      {state.status === 'error' ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={styles.error}>{state.message}</Text>
          <ELearningButton label="Try again" variant="secondary" onPress={reload} />
        </View>
      ) : null}
      {state.status === 'ready' && blocks.length === 0 ? <Text style={styles.muted}>No learner is blocked. Everyone enrolled can ask for offline licences.</Text> : null}
      {blocks.map((block) => (
        <View key={block.userId} style={styles.blockRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.body} numberOfLines={1}>{block.displayName}</Text>
            <Text style={styles.muted}>{blockDetail(block, formatDate)}</Text>
          </View>
          <ELearningButton label="Lift" variant="secondary" accessibilityLabel={`Lift the block for ${block.displayName}`} onPress={() => openConfirm({ kind: 'lift', block })} />
        </View>
      ))}
      {state.status === 'ready' && state.nextCursor ? (
        <ELearningButton label="Show more" variant="secondary" isBusy={loadingMore} busyLabel="Loading…" onPress={() => void handleLoadMore()} />
      ) : null}
      {moreError ? <Text accessibilityRole="alert" style={styles.error}>{moreError}</Text> : null}
      {picking ? (
        <LearnerPickerSheet courseId={courseId} blocks={blocks} onClose={() => setPicking(false)}
          onPick={(learner) => { setPicking(false); openConfirm({ kind: 'block', learner }); }} />
      ) : null}
      <CustomModal
        visible={confirm !== null}
        type={stage === 'done' ? 'success' : confirm?.kind === 'block' ? 'danger' : 'warning'}
        title={confirmTitle}
        message={confirmMessage}
        confirmText={stage === 'done' ? 'Close' : confirm?.kind === 'block' ? 'Block' : 'Lift block'}
        cancelText={stage === 'done' ? undefined : 'Cancel'}
        isLoading={stage === 'working'}
        onConfirm={() => void handleConfirm()}
        onCancel={closeConfirm}
        onClose={closeConfirm}
      />
    </View>
  );
}

type LearnerPickerSheetProps = { courseId: string; blocks: LicenceBlock[]; onClose: () => void; onPick: (learner: RosterLearner) => void };

/** The course roster (an existing staff action) without the learners already blocked; choosing one asks to confirm. */
function LearnerPickerSheet({ courseId, blocks, onClose, onPick }: LearnerPickerSheetProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [roster, setRoster] = useState<RosterState>({ status: 'loading' });
  const [key, setKey] = useState(0);

  useEffect(() => {
    let active = true;
    setRoster({ status: 'loading' });
    teachingWorkflowService.getRoster(courseId, null)
      .then((result) => { if (active) setRoster({ status: 'ready', learners: blockableLearners(result.learners, blocks), truncated: result.truncated }); })
      .catch((error: unknown) => {
        console.error('[LearnerPickerSheet] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (active) setRoster({ status: 'error', message: recordsErrorMessage(error, 'The roster could not load.') });
      });
    return () => { active = false; };
  }, [courseId, blocks, key]);

  return (
    <ScheduleSheet visible title="Block a learner" description="Choose who may no longer keep this course's files offline." onClose={onClose}
      footer={<ELearningButton label="Cancel" variant="secondary" onPress={onClose} />}>
      {roster.status === 'loading' ? <Skeleton width="100%" height={44} borderRadius={12} /> : null}
      {roster.status === 'error' ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={styles.error}>{roster.message}</Text>
          <ELearningButton label="Try again" variant="secondary" onPress={() => setKey((value) => value + 1)} />
        </View>
      ) : null}
      {roster.status === 'ready' && roster.learners.length === 0 ? (
        <Text style={styles.muted}>There is no learner to block: everyone enrolled is already blocked, or nobody is enrolled yet.</Text>
      ) : null}
      {roster.status === 'ready' && roster.truncated ? <Text style={styles.muted}>Only the first part of a large roster is listed.</Text> : null}
      {roster.status === 'ready' ? roster.learners.map((learner) => (
        <Pressable key={learner.userId} accessibilityRole="button" accessibilityLabel={`Block ${learner.displayName}`} accessibilityHint="Asks you to confirm"
          onPress={() => onPick(learner)} style={({ pressed }) => [styles.pickRow, pressed ? { backgroundColor: colors.control } : null]}>
          <Text style={styles.body} numberOfLines={1}>{learner.displayName}</Text>
        </Pressable>
      )) : null}
    </ScheduleSheet>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  box: { gap: 8, padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  body: { color: colors.secondaryText, fontSize: 14, lineHeight: 20 },
  error: { color: colors.destructiveText, fontSize: 13 },
  blockRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 4 },
  pickRow: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
