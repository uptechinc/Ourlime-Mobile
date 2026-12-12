import { useEffect, useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PostService, type PostItem } from '@/lib/services/PostService';
import { pollSettingsService } from '@/lib/services/PollSettingsService';
import { pollVoteErrorMessage, pollVoteService, type FeedPollResponse } from '@/lib/services/PollVoteService';
import { HiddenResultsNote, PollResultsTable, PollStateBadge, ResultsViewToggle } from './PollResultsTable';
import PollManageActions from './PollManageActions';
import type { PollLifecycle } from '@/lib/types/polls';

type FeedPollBodyProps = {
  post: PostItem;
  currentUserId: string | null;
  nowMs: number;
  onPostUpdate: (post: PostItem) => void;
  onFeedback: (title: string, message: string) => void;
};

const postService = PostService.getInstance();

const remaining = (targetMs: number, nowMs: number): string => {
  const difference = targetMs - nowMs;
  const days = Math.floor(difference / 86_400_000);
  const hours = Math.floor((difference % 86_400_000) / 3_600_000);
  const minutes = Math.floor((difference % 3_600_000) / 60_000);
  const seconds = Math.floor((difference % 60_000) / 1000);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${Math.max(0, seconds)}s`;
};

/**
 * A home-feed poll's body (the website's FeedPollBody): state and timing, single or multiple choice, results shown or
 * held back by the poll's policy ("Results after you vote" / "Results when the poll closes"), bars or a table, and
 * close/archive/export for the author. Votes go through castPollVote; scheduled and closed polls refuse them.
 */
export default function FeedPollBody({ post, currentUserId, nowMs, onPostUpdate, onFeedback }: FeedPollBodyProps) {
  const { isDark, colors } = useAppTheme();
  const settings = post.pollSettings;
  const isOwner = Boolean(currentUserId) && currentUserId === post.userId;
  const policy = settings?.resultsVisibility ?? 'always';
  const allowMultiple = settings?.allowMultiple === true;
  const fallbackClose = post.pollEndTime ? Date.parse(post.pollEndTime) : Date.parse(post.createdAt) + (post.pollDuration ?? 24) * 3_600_000;
  const closesAt = settings?.closesAt ? Date.parse(settings.closesAt) : fallbackClose;
  const opensAt = settings?.opensAt ? Date.parse(settings.opensAt) : null;
  const [lifecycleOverride, setLifecycleOverride] = useState<PollLifecycle | null>(null);
  const lifecycle = lifecycleOverride ?? pollSettingsService.feedLifecycle(settings, Number.isFinite(fallbackClose) ? fallbackClose : null, nowMs);
  const legacyChoice = currentUserId ? post.pollVotes?.[currentUserId] : undefined;
  const [selected, setSelected] = useState<string[]>(legacyChoice ? [legacyChoice] : []);
  const [counts, setCounts] = useState<Record<string, number>>(() => Object.fromEntries((post.pollOptions ?? []).map((option) => [option.id, option.votes])));
  const [voters, setVoters] = useState<number>(post.pollTotal ?? 0);
  const [privateLoaded, setPrivateLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const hasVoted = selected.length > 0;
  const resultsVisible = pollSettingsService.canSeeResults(policy, { isCreator: isOwner, hasVoted }, lifecycle);
  const canVote = lifecycle === 'open' && !busy;

  // Each answer is a private record (castPollVote); read this member's own once the card mounts.
  useEffect(() => {
    if (!currentUserId || legacyChoice) return;
    let cancelled = false;
    void pollVoteService.loadOwnFeedVotes(post.id, currentUserId).then((optionIds) => {
      if (!cancelled && optionIds.length) setSelected(optionIds);
    });
    return () => { cancelled = true; };
  }, [currentUserId, post.id, legacyChoice]);

  // Totals released later live in a private record the rules open once this viewer may see them.
  useEffect(() => {
    if (policy === 'always' || !resultsVisible || privateLoaded) return;
    let cancelled = false;
    void pollVoteService.loadFeedResults(post.id).then((result) => {
      if (cancelled || !result) return;
      setCounts(result.counts);
      setVoters(result.total);
      setPrivateLoaded(true);
    });
    return () => { cancelled = true; };
  }, [policy, resultsVisible, privateLoaded, post.id]);

  const total = useMemo(() => (allowMultiple ? voters : Object.values(counts).reduce((sum, votes) => sum + votes, 0)), [allowMultiple, voters, counts]);

  const handleVote = async (optionId: string) => {
    if (!currentUserId) return onFeedback('Sign in required', 'Sign in to vote in polls.');
    if (!canVote) return;
    if (!allowMultiple && selected[0] === optionId) return;
    setBusy(true);
    try {
      const result = await postService.voteOnPoll(post.id, currentUserId, optionId);
      setSelected(result.selectedOptionIds);
      if (!result.resultsHidden) {
        setCounts(result.counts);
        setVoters(result.total);
        setPrivateLoaded(true);
      } else {
        setVoters(result.total || voters);
      }
      onPostUpdate({ ...post, pollTotal: result.total || post.pollTotal });
    } catch (error: unknown) {
      console.error('[FeedPollBody.handleVote] Error:', error);
      onFeedback('Vote not saved', pollVoteErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const timing = lifecycle === 'scheduled' ? `Opens ${pollSettingsService.formatMoment(opensAt)}`
    : lifecycle === 'open' && Number.isFinite(closesAt) ? `${remaining(closesAt, nowMs)} remaining`
      : 'Poll ended';

  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <PollStateBadge lifecycle={lifecycle} />
        <Text style={{ flex: 1, color: colors.mutedText, fontSize: 12 }}>
          {pollSettingsService.describe({ resultsVisibility: policy, anonymous: settings?.anonymous === true, allowMultiple })}
        </Text>
      </View>
      {showTable && resultsVisible ? (
        <PollResultsTable caption={post.caption || 'Poll'} total={total} denominatorLabel={allowMultiple ? 'voters' : 'votes'}
          rows={(post.pollOptions ?? []).map((option) => ({ label: option.text, votes: counts[option.id] ?? 0, selected: selected.includes(option.id) }))} />
      ) : (
        (post.pollOptions ?? []).map((option) => {
          const votes = counts[option.id] ?? 0;
          const percentage = resultsVisible && total > 0 ? Math.round((votes / total) * 100) : 0;
          const isSelected = selected.includes(option.id);
          return (
            <TouchableOpacity key={option.id} onPress={() => void handleVote(option.id)} disabled={!canVote}
              accessibilityRole={allowMultiple ? 'checkbox' : 'radio'} accessibilityState={{ checked: isSelected, disabled: !canVote }}
              accessibilityLabel={resultsVisible ? `${option.text}, ${votes} ${votes === 1 ? 'vote' : 'votes'}, ${percentage} percent` : option.text}
              style={{ marginBottom: 10, padding: 14, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: isSelected ? '#10b981' : colors.border, backgroundColor: colors.elevated }}>
              {resultsVisible ? <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${percentage}%`, backgroundColor: isDark ? '#065f46' : '#d1fae5' }} /> : null}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ flex: 1, color: colors.text, fontWeight: isSelected ? '700' : '600' }}>{option.text}{isSelected ? ' ✓' : ''}</Text>
                {resultsVisible ? <Text style={{ color: colors.mutedText, fontSize: 13 }}>{percentage}% · {votes}</Text> : null}
              </View>
            </TouchableOpacity>
          );
        })
      )}
      {!resultsVisible ? <HiddenResultsNote policy={policy} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={{ color: colors.mutedText, fontSize: 13 }}>{voters} {voters === 1 ? 'voter' : 'voters'}</Text>
        {resultsVisible ? <ResultsViewToggle showTable={showTable} onChange={setShowTable} /> : null}
        <Text style={{ color: lifecycle === 'open' ? '#059669' : lifecycle === 'scheduled' ? colors.warningText : '#c64d53', fontSize: 13, fontWeight: '600' }}>{timing}</Text>
      </View>
      {isOwner && settings?.anonymous ? <Text style={{ marginTop: 6, color: colors.mutedText, fontSize: 12 }}>Anonymous poll: you see totals only.</Text> : null}
      {isOwner && !settings?.anonymous ? <FeedPollResponses post={post} /> : null}
      <PollManageActions kind="feed" pollId={post.id} lifecycle={lifecycle} canManage={isOwner} canExport={isOwner} onChanged={setLifecycleOverride} />
    </View>
  );
}

/** The author's "View responses": each option with every voter who picked it (multiple choice lists a voter under each). */
function FeedPollResponses({ post }: { post: PostItem }) {
  const { colors } = useAppTheme();
  const [open, setOpen] = useState(false);
  const [responses, setResponses] = useState<FeedPollResponse[] | null>(null);
  const [failed, setFailed] = useState(false);

  const toggle = () => {
    setOpen((value) => !value);
    if (responses || open) return;
    void pollVoteService.loadFeedResponses(post.id, post.pollVotes ?? {})
      .then(setResponses)
      .catch((error: unknown) => {
        console.error('[FeedPollResponses.load] Error:', error);
        setFailed(true);
      });
  };

  return (
    <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
      <TouchableOpacity onPress={toggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
        <Text style={{ color: colors.accentText, fontWeight: '800', fontSize: 13 }}>{open ? 'Hide responses' : 'View responses'}</Text>
      </TouchableOpacity>
      {open ? (
        failed ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>Responses could not be loaded.</Text>
          : !responses ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>Loading…</Text>
            : (post.pollOptions ?? []).map((option) => {
              const voters = responses.filter((response) => response.optionIds.includes(option.id));
              return (
                <View key={option.id} style={{ marginTop: 8, padding: 11, borderRadius: 12, backgroundColor: colors.control }}>
                  <Text style={{ color: colors.text, fontWeight: '800' }}>{option.text}</Text>
                  <Text style={{ marginTop: 3, color: colors.mutedText, fontSize: 12 }}>
                    {voters.length === 0 ? 'No responses yet' : voters.map((voter) => (voter.userName ? `@${voter.userName}` : 'A member')).join(', ')}
                  </Text>
                </View>
              );
            })
      ) : null}
    </View>
  );
}
