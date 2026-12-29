import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { RotateCcw } from 'lucide-react-native';
import { toast } from 'sonner-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { peopleCount, VISIBILITY_CHOICES } from '@/lib/messaging/groupChatText';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupChatVisibility } from '@/lib/types/groupChat';
import SectionLabel from '../info/SectionLabel';
import SheetNote from '../info/SheetNote';
import GroupChatAvatar from '../list/GroupChatAvatar';
import type { ChosenCommunity } from './CommunityChooserSheet';
import FormSheet from './FormSheet';

type LinkGroupSheetProps = {
  /** What is fixed: a group that goes into a Community picked here, or a Community that gets one of the person's groups. */
  source: { kind: 'group'; chatId: string; name: string; communityId: string } | { kind: 'community'; communityId: string; title: string };
  onLinked?: () => void;
  onClose: () => void;
};

type Choice = { id: string; name: string; detail?: string; imageUrl: string };

/** Puts a group that already exists in a Community. Its people join the Community; its messages stay. */
export default function LinkGroupSheet({ source, onLinked, onClose }: LinkGroupSheetProps) {
  const { colors } = useAppTheme();
  const { rows, isLoading } = useGroupChatRows();
  const [communities, setCommunities] = useState<ChosenCommunity[] | null>(null);
  const [loadProblem, setLoadProblem] = useState<string | null>(null);
  const [chosenId, setChosenId] = useState('');
  const [visibility, setVisibility] = useState<GroupChatVisibility>('open');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isPickingGroup = source.kind === 'community';

  const load = useCallback(async (): Promise<void> => {
    setLoadProblem(null);
    try {
      setCommunities((await groupChatService.call<'my_communities'>({ action: 'my_communities' })).communities);
    } catch (error: unknown) {
      setLoadProblem(groupChatErrorMessage(error, 'Could not load your Communities.'));
    }
  }, []);
  useEffect(() => { if (!isPickingGroup) void load(); }, [isPickingGroup, load]);

  const choices: Choice[] | null = isPickingGroup
    ? isLoading ? null : rows.filter((row) => row.kind === 'group' && row.role === 'admin' && row.communityId !== source.communityId)
      .map((row) => ({ id: row.chatId, name: row.name, imageUrl: row.imageUrl || row.communityImageUrl, ...(row.communityTitle ? { detail: `In ${row.communityTitle}` } : {}) }))
    : communities?.filter((community) => community.canCreate && community.communityId !== source.communityId).map((community) => ({ id: community.communityId, name: community.title, imageUrl: community.imageUrl })) ?? null;
  const chosen = choices?.find((choice) => choice.id === chosenId);
  const communityName = isPickingGroup ? source.title : chosen?.name ?? '';
  const isMoving = isPickingGroup ? Boolean(chosen?.detail) : Boolean(source.communityId);

  const link = async (): Promise<void> => {
    if (!chosen) return;
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const { skipped } = await groupChatService.call<'link_group'>({ action: 'link_group', chatId: isPickingGroup ? chosen.id : source.chatId, communityId: isPickingGroup ? source.communityId : chosen.id, visibility });
      onClose();
      onLinked?.();
      toast.success(`${isPickingGroup ? chosen.name : source.name} is in ${communityName} now.`);
      if (skipped.length > 0) toast.warning(`${peopleCount(skipped.length)} may not join ${communityName} and left the group.`);
    } catch (error: unknown) {
      console.error('[LinkGroupSheet.link] Error:', error);
      setErrorMessage(groupChatErrorMessage(error, 'The group was not moved. Try again.'));
      setIsSaving(false);
    }
  };

  return (
    <FormSheet
      title={isPickingGroup ? `Add a group to ${source.title}` : `Put ${source.name} in a Community`} actionLabel={isMoving ? 'Move' : 'Add'} isActionDisabled={!chosen} isSaving={isSaving} savingLabel="Moving the group…"
      errorMessage={errorMessage ?? loadProblem} onAction={() => void link()} onClose={onClose}
    >
      {loadProblem ? <PickerRow role="button" label="Try again" leading={<RotateCcw size={20} color={colors.icon} />} onPress={() => void load()} />
        : choices === null ? <ActivityIndicator accessibilityLabel="Loading" color={colors.accent} style={{ paddingVertical: 24 }} />
        : choices.length === 0 ? <SheetNote text={isPickingGroup ? 'You are not an admin of another group.' : 'There is no other Community where you can add groups.'} /> : (
          <View accessibilityRole="radiogroup" accessibilityLabel={isPickingGroup ? 'Group' : 'Community'}>
            {choices.map((choice) => (
              <PickerRow key={choice.id} label={choice.name} detail={choice.detail} isSelected={choice.id === chosenId} isDisabled={isSaving} leading={<GroupChatAvatar name={choice.name} imageUrl={choice.imageUrl} size={32} />} onPress={() => setChosenId(choice.id)} />
            ))}
          </View>
        )}
      {chosen ? (
        <>
          <SectionLabel text="Who can join" />
          <View accessibilityRole="radiogroup">
            {VISIBILITY_CHOICES.map((choice) => <PickerRow key={choice.value} label={choice.label} detail={choice.detail} isSelected={visibility === choice.value} isDisabled={isSaving} onPress={() => setVisibility(choice.value)} />)}
          </View>
          <SheetNote text={`Everyone in the group joins ${communityName}. The messages stay.`} />
        </>
      ) : null}
    </FormSheet>
  );
}
