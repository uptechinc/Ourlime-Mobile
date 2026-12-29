import { View } from 'react-native';
import { CircleAlert } from 'lucide-react-native';
import { CommunityHomeRow, CommunityHomeSheetHost, type CommunityHomeSheet } from '@/components/chat/group/community/CommunityHomeParts';
import OfflineNote from '@/components/chat/group/community/OfflineNote';
import ChatListNotice from '@/components/chat/group/list/ChatListNotice';
import ChatListSkeleton from '@/components/chat/group/list/ChatListSkeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useCommunityHome } from '@/lib/hooks/useCommunityHome';
import { useSheets } from '@/lib/hooks/useSheets';

type CommunityChatsWorkspaceProps = { communityId: string; title: string; viewerId: string };

/**
 * The Community page's Chats tab: the same rows as CommunityChatsScreen, drawn inside the page's own scroll view
 * (a Community has at most 100 chats, so they are not virtualised here).
 */
export default function CommunityChatsWorkspace({ communityId, title, viewerId }: CommunityChatsWorkspaceProps) {
  const { colors } = useAppTheme();
  const state = useCommunityHome(communityId);
  const sheets = useSheets<CommunityHomeSheet>();
  const hasContent = state.home !== null || state.mine.length > 0;
  return (
    <View style={{ backgroundColor: colors.surface, paddingBottom: 16 }}>
      {!hasContent ? (
        state.isLoading ? <ChatListSkeleton count={4} isSquare /> : (
          <ChatListNotice Icon={CircleAlert} isError title="Groups are unavailable" message={state.errorMessage ?? 'Could not load the groups.'} actionLabel="Try again" onAction={() => void state.refresh()} />
        )
      ) : (
        <>
          {state.errorMessage ? <OfflineNote message={state.errorMessage} onRetry={() => void state.refresh()} /> : null}
          {state.rows.map((row) => <CommunityHomeRow key={row.key} row={row} state={state} viewerId={viewerId} openSheet={sheets.openSheet} />)}
        </>
      )}
      <CommunityHomeSheetHost state={state} communityId={communityId} title={title} viewerId={viewerId} sheets={sheets} />
    </View>
  );
}
