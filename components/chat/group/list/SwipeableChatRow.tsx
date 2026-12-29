import type { ReactNode } from 'react';
import { Archive, ArchiveRestore, MailOpen, MessageCircle } from 'lucide-react-native';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import SwipeRow from '@/components/projectManagement/work/SwipeRow';
import type { ChatListItem } from '@/lib/messaging/chatList';

type SwipeableChatRowProps = {
  item: ChatListItem;
  /** Off while chats are being chosen. */
  isEnabled: boolean;
  onToggleRead: (item: ChatListItem) => void;
  onToggleArchive: (item: ChatListItem) => void;
  children: ReactNode;
};

const ARCHIVE_COLOR = '#475569';

/** Swipe a chat right to mark it read or unread, left to archive it. Holding it offers the same, and more. */
export default function SwipeableChatRow({ item, isEnabled, onToggleRead, onToggleArchive, children }: SwipeableChatRowProps) {
  const isUnread = item.unreadCount > 0;
  const ReadIcon = isUnread ? MailOpen : MessageCircle;
  const ArchiveIcon = item.isArchived ? ArchiveRestore : Archive;
  return (
    <SwipeRow
      isEnabled={isEnabled}
      onRight={{ label: isUnread ? 'Read' : 'Unread', color: PROJECT_ACTION_GREEN, icon: <ReadIcon size={22} color="#ffffff" />, onSwipe: () => onToggleRead(item) }}
      onLeft={{ label: item.isArchived ? 'Unarchive' : 'Archive', color: ARCHIVE_COLOR, icon: <ArchiveIcon size={22} color="#ffffff" />, onSwipe: () => onToggleArchive(item) }}
    >
      {children}
    </SwipeRow>
  );
}
