import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { RotateCcw } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupChatResult } from '@/lib/types/groupChat';
import SheetNote from '../info/SheetNote';
import GroupChatAvatar from '../list/GroupChatAvatar';

export type ChosenCommunity = GroupChatResult['my_communities']['communities'][number];

type CommunityChooserSheetProps = { visible: boolean; onSelect: (community: ChosenCommunity) => void; onClose: () => void };

/** In which Community the new group goes: those where this person may make one. */
export default function CommunityChooserSheet(props: CommunityChooserSheetProps) {
  return props.visible ? <CommunityChooserContent {...props} /> : null;
}

function CommunityChooserContent({ onSelect, onClose }: CommunityChooserSheetProps) {
  const { colors } = useAppTheme();
  const [communities, setCommunities] = useState<ChosenCommunity[] | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    try {
      const result = await groupChatService.call<'my_communities'>({ action: 'my_communities' });
      setCommunities(result.communities.filter((community) => community.canCreate));
    } catch (error: unknown) {
      setErrorMessage(groupChatErrorMessage(error, 'Could not load your Communities.'));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <PickerSheet visible title="Choose a Community" onClose={onClose}>
      {errorMessage ? (
        <>
          <SheetNote text={errorMessage} />
          <PickerRow role="button" label="Try again" leading={<RotateCcw size={20} color={colors.icon} />} onPress={() => void load()} />
        </>
      ) : communities === null ? (
        <ActivityIndicator accessibilityLabel="Loading your Communities" color={colors.accent} style={{ paddingVertical: 24 }} />
      ) : communities.length === 0 ? (
        <SheetNote text="You are not in a Community where you can make a group. Start your own with New community." />
      ) : (
        <ScrollView>
          {communities.map((community) => (
            <PickerRow
              key={community.communityId} role="button" label={community.title}
              leading={<GroupChatAvatar name={community.title} imageUrl={community.imageUrl} size={32} />}
              onPress={() => onSelect(community)}
            />
          ))}
        </ScrollView>
      )}
    </PickerSheet>
  );
}
