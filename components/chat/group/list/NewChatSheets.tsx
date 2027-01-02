import { useState } from 'react';
import type { ConversationEntry } from '@/lib/messaging/MessagingService';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import CommunityChooserSheet, { type ChosenCommunity } from '../community/CommunityChooserSheet';
import CreateCommunitySheet from '../community/CreateCommunitySheet';
import CreateGroupChatSheet from '../community/CreateGroupChatSheet';
import CreateStandaloneGroupSheet from '../community/CreateStandaloneGroupSheet';
import NewChatMenu from './NewChatMenu';
import NewMessageSheet from './NewMessageSheet';

export type NewSheet = 'new' | 'person' | 'group' | 'community' | 'chooseCommunity' | 'communityChat';

type NewChatSheetsProps = {
  sheet: string | null;
  viewerId: string;
  people: readonly ConversationEntry[];
  onOpen: (sheet: NewSheet) => void;
  onSelectPerson: (person: ConversationEntry) => void;
  onOpenPerson: (userId: string) => void;
  onClose: () => void;
};

/** Everything behind the chat list's New button. */
export default function NewChatSheets({ sheet, viewerId, people, onOpen, onSelectPerson, onOpenPerson, onClose }: NewChatSheetsProps) {
  const [community, setCommunity] = useState<ChosenCommunity | null>(null);
  const { rows } = useGroupChatRows();
  const announcementsChatId = rows.find((row) => row.communityId === community?.communityId && row.kind === 'announcements')?.chatId ?? '';
  return (
    <>
      <NewChatMenu visible={sheet === 'new'} onNewChat={() => onOpen('person')} onNewGroup={() => onOpen('group')} onNewCommunity={() => onOpen('community')} onNewCommunityChat={() => onOpen('chooseCommunity')} onClose={onClose} />
      <NewMessageSheet visible={sheet === 'person'} people={people} onSelect={onSelectPerson} onOpenPerson={onOpenPerson} onClose={onClose} />
      {sheet === 'group' ? <CreateStandaloneGroupSheet viewerId={viewerId} onClose={onClose} /> : null}
      <CreateCommunitySheet visible={sheet === 'community'} viewerId={viewerId} onClose={onClose} />
      <CommunityChooserSheet visible={sheet === 'chooseCommunity'} onSelect={(chosen) => { setCommunity(chosen); onOpen('communityChat'); }} onClose={onClose} />
      {community ? (
        <CreateGroupChatSheet visible={sheet === 'communityChat'} communityId={community.communityId} communityTitle={community.title} announcementsChatId={announcementsChatId} viewerId={viewerId} onClose={onClose} />
      ) : null}
    </>
  );
}
