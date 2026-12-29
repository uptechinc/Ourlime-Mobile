import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CheckCircle2, Circle } from 'lucide-react-native';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { communityWorkspaceErrorMessage, communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import type { CommunityOwnerCandidate, CommunityWorkspaceOverview } from '@/lib/types/communityWorkspace';
import { WorkspaceButton, WorkspaceCard, WorkspaceSheet, WorkspaceStatus } from './WorkspaceParts';

type Props = {
  communityId: string;
  /** Called with what the viewer, now an admin, may still do. */
  onHandedOver: (overview: CommunityWorkspaceOverview) => void;
};

/** For the owner only: giving the Community to one of its admins, which is also how an owner can leave it. */
export default function CommunityOwnerCard({ communityId, onHandedOver }: Props) {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [candidates, setCandidates] = useState<CommunityOwnerCandidate[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const selected = candidates?.find((candidate) => candidate.userId === selectedId) ?? null;

  const load = async () => {
    setCandidates(null);
    setLoadError(null);
    try {
      setCandidates((await communityWorkspaceService.call({ action: 'listOwnerCandidates', communityId })).candidates);
    } catch (failure: unknown) { setLoadError(communityWorkspaceErrorMessage(failure)); }
  };
  const open = () => {
    setSelectedId(null);
    setSaveError(null);
    setIsOpen(true);
    void load();
  };
  const handOver = async () => {
    if (!selected) return;
    setIsWorking(true);
    setSaveError(null);
    try {
      const overview = await communityWorkspaceService.call({ action: 'transfer_ownership', communityId, userId: selected.userId });
      setIsOpen(false);
      onHandedOver(overview);
    } catch (failure: unknown) { setSaveError(communityWorkspaceErrorMessage(failure)); } finally { setIsWorking(false); }
  };

  return (
    <WorkspaceCard title="Owner" description="You own this Community. To leave it, hand it over to an admin first." action={<WorkspaceButton label="Hand over" accessibilityLabel="Hand over this Community" onPress={open} />}>
      <WorkspaceSheet visible={isOpen} title="Hand over this Community" onClose={() => setIsOpen(false)} primaryLabel="Hand over" onPrimary={() => void handOver()} primaryDisabled={!selected} isWorking={isWorking} error={saveError}>
        <Text style={{ color: colors.secondaryText, lineHeight: 20 }}>Choose the admin who becomes the owner.</Text>
        <WorkspaceStatus isLoading={!candidates && !loadError} error={loadError} onRetry={() => void load()}
          empty={candidates?.length === 0 ? 'There are no admins to choose from. Make someone an admin first, in the Members tab.' : null} />
        {candidates?.length ? (
          <View accessibilityRole="radiogroup" accessibilityLabel="New owner" style={{ gap: 8 }}>
            {candidates.map((candidate) => {
              const isSelected = candidate.userId === selectedId;
              return (
                <Pressable key={candidate.userId} accessibilityRole="radio" accessibilityState={{ checked: isSelected, disabled: isWorking }} accessibilityLabel={candidate.name} disabled={isWorking} onPress={() => setSelectedId(candidate.userId)}
                  style={{ minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderWidth: 1, borderRadius: 12, borderColor: isSelected ? colors.accent : colors.border, backgroundColor: colors.surface }}>
                  <UserAvatar userId={candidate.userId} profileImage={candidate.profileImage || null} firstName={candidate.name} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700' }}>{candidate.name}</Text>
                    {candidate.userName ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12 }}>@{candidate.userName}</Text> : null}
                  </View>
                  {isSelected ? <CheckCircle2 size={20} color={colors.accent} /> : <Circle size={20} color={colors.mutedText} />}
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {selected ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText, lineHeight: 20 }}>{selected.name} becomes the owner and you stay an admin. Only {selected.name} can give it back.</Text> : null}
      </WorkspaceSheet>
    </WorkspaceCard>
  );
}
