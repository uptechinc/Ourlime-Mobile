import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SmilePlus } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceErrorMessage, communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import {
  COMMUNITY_REACTION_EMOJI,
  COMMUNITY_REACTION_LABELS,
  COMMUNITY_REACTIONS,
  type CommunityReaction,
  type CommunityReactionSummary,
} from '@/lib/types/communityWorkspace';

/** Reaction totals for the Community posts on screen, in one bounded call (at most 50 posts). */
export function useCommunityReactions(communityId: string, postIds: string[], enabled: boolean) {
  const [summaries, setSummaries] = useState<{ [postId: string]: CommunityReactionSummary }>({});
  const key = postIds.slice(0, 50).join(',');
  const generation = useRef(0);
  useEffect(() => {
    if (!enabled || !communityId || !key) return;
    const current = ++generation.current;
    communityWorkspaceService.call({ action: 'reactionSummary', communityId, postIds: key.split(',') })
      .then((result) => { if (generation.current === current) setSummaries((previous) => ({ ...previous, ...result })); })
      .catch((error: unknown) => console.error('[useCommunityReactions] Error:', error instanceof Error ? error.message : 'summary failed'));
  }, [communityId, enabled, key]);
  const react = useCallback(async (postId: string, reaction: CommunityReaction | null): Promise<string | null> => {
    try {
      const summary = await communityWorkspaceService.call({ action: 'react', communityId, postId, reaction });
      setSummaries((previous) => ({ ...previous, [postId]: summary }));
      return null;
    } catch (error: unknown) {
      return communityWorkspaceErrorMessage(error, 'Your reaction could not be saved.');
    }
  }, [communityId]);
  return { summaries, react };
}

type Props = { summary: CommunityReactionSummary | undefined; canReact: boolean; onReact: (reaction: CommunityReaction | null) => Promise<string | null> };

/** Reactions besides likes under a Community post: one per member; choosing the same one again removes it. */
export default function CommunityPostReactions({ summary, canReact, onReact }: Props) {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const counted = COMMUNITY_REACTIONS.filter((reaction) => (summary?.counts[reaction] ?? 0) > 0);
  if (!canReact && !counted.length) return null;

  const choose = async (reaction: CommunityReaction) => {
    setIsOpen(false);
    setIsSaving(true);
    setError(await onReact(summary?.mine === reaction ? null : reaction));
    setIsSaving(false);
  };

  return (
    <View style={{ gap: 8, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        {canReact ? (
          <Pressable accessibilityRole="button" accessibilityLabel={summary?.mine ? `Your reaction: ${COMMUNITY_REACTION_LABELS[summary.mine]}` : 'Add a reaction'}
            accessibilityState={{ expanded: isOpen, disabled: isSaving }} disabled={isSaving} onPress={() => setIsOpen(!isOpen)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36, borderRadius: 999, paddingHorizontal: 11, backgroundColor: summary?.mine ? colors.successSurface : colors.control }}>
            {summary?.mine ? <Text>{COMMUNITY_REACTION_EMOJI[summary.mine]}</Text> : <SmilePlus size={16} color={colors.secondaryText} />}
            <Text style={{ color: summary?.mine ? colors.successText : colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{summary?.mine ? COMMUNITY_REACTION_LABELS[summary.mine] : 'React'}</Text>
          </Pressable>
        ) : null}
        {counted.map((reaction) => (
          <View key={reaction} accessible accessibilityLabel={`${summary?.counts[reaction]} ${COMMUNITY_REACTION_LABELS[reaction]}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: colors.control }}>
            <Text>{COMMUNITY_REACTION_EMOJI[reaction]}</Text>
            <Text style={{ color: colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{summary?.counts[reaction]}</Text>
          </View>
        ))}
      </View>
      {isOpen ? (
        <View accessibilityRole="menu" style={{ flexDirection: 'row', alignSelf: 'flex-start', gap: 4, padding: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.elevated }}>
          {COMMUNITY_REACTIONS.map((reaction) => (
            <Pressable key={reaction} accessibilityRole="menuitem" accessibilityLabel={COMMUNITY_REACTION_LABELS[reaction]} onPress={() => void choose(reaction)}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: summary?.mine === reaction ? colors.successSurface : 'transparent' }}>
              <Text style={{ fontSize: 22 }}>{COMMUNITY_REACTION_EMOJI[reaction]}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 12 }}>{error}</Text> : null}
    </View>
  );
}
