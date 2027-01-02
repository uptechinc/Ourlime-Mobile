import { Forward, Reply, Star, Trash2 } from 'lucide-react-native';
import ChatPhotoViewer from '@/components/chat/ChatPhotoViewer';
import ChatVideoViewer from '@/components/chat/ChatVideoViewer';
import { DeleteMessageModal } from '@/components/chat/DeleteMessageModal';
import { DocumentPreviewModal } from '@/components/chat/DocumentPreviewModal';
import StartCallSheet from '@/components/chat/group/conversation/StartCallSheet';
import AlbumViewer, { type AlbumPhotoAction } from '@/components/chat/group/conversation/AlbumViewer';
import AnnouncementRepliesSheet from '@/components/chat/group/conversation/AnnouncementRepliesSheet';
import ForwardSheet from '@/components/chat/group/conversation/ForwardSheet';
import MakeTaskSheet from '@/components/chat/group/conversation/MakeTaskSheet';
import GroupSwitcherSheet from '@/components/chat/group/conversation/GroupSwitcherSheet';
import NewEventSheet from '@/components/chat/group/conversation/NewEventSheet';
import NewPollSheet from '@/components/chat/group/conversation/NewPollSheet';
import PeopleSectionsSheet, { type SheetPerson } from '@/components/chat/group/conversation/PeopleSectionsSheet';
import PinDurationSheet from '@/components/chat/group/conversation/PinDurationSheet';
import PollOptionSheet from '@/components/chat/group/conversation/PollOptionSheet';
import ShareContactSheet from '@/components/chat/group/conversation/ShareContactSheet';
import ShareLocationSheet from '@/components/chat/group/conversation/ShareLocationSheet';
import { canForwardMessage, describeGroupMessage, formatReadTime, splitReaders } from '@/components/chat/group/conversation/conversationRules';
import type { Conversation } from '@/components/chat/group/conversation/useConversation';
import ReportPostModal from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/ReportPostModal';
import CustomModal from '@/components/ui/CustomModal';
import { peopleByResponse } from '@/lib/chat/groupMessageFeatures';
import { findChatPhoto } from '@/lib/messaging/chatPhoto';
import { saveChatFile } from '@/lib/messaging/saveChatFile';
import { groupChatPath, type GroupChatMember } from '@/lib/types/groupChat';

type ConversationDialogsProps = { chatId: string; userId: string; conversation: Conversation };

const toPerson = (member: GroupChatMember): SheetPerson => ({ userId: member.userId, name: member.name, image: member.profileImage });
const toReader = (member: GroupChatMember): SheetPerson => ({ ...toPerson(member), detail: `Last read ${formatReadTime(member.lastReadAt)}` });

/** The one window open over the conversation. */
export default function ConversationDialogs({ chatId, userId, conversation }: ConversationDialogsProps) {
  const { dialog, setDialog, chat, members, people, timeline, sendPoll, shareTask, actions, isAdmin, selection } = conversation;
  const handleClose = (): void => setDialog(null);
  if (!dialog) return null;

  if (dialog.kind === 'forward') return <ForwardSheet messages={dialog.messages} userId={userId} chatId={chatId} onClose={handleClose} />;
  if (dialog.kind === 'task') return <MakeTaskSheet message={dialog.message} userId={userId} onCreated={shareTask} onClose={handleClose} />;
  if (dialog.kind === 'poll') return <NewPollSheet onSend={sendPoll} onClose={handleClose} />;
  if (dialog.kind === 'image') return <ChatPhotoViewer photo={findChatPhoto(dialog.url, timeline.messages)} onClose={handleClose} />;
  if (dialog.kind === 'video') return <ChatVideoViewer url={dialog.attachment.url} title={dialog.attachment.fileName} onClose={handleClose} onSave={() => void saveChatFile(dialog.attachment)} />;
  if (dialog.kind === 'document') return <DocumentPreviewModal visible attachment={dialog.attachment} onClose={handleClose} />;

  if (dialog.kind === 'album') {
    const { handlers, rights, starredIds } = conversation;
    const actionsOf = (messageId: string): AlbumPhotoAction[] => {
      const photo = dialog.messages.find((item) => item.id === messageId);
      if (!photo || photo.localState) return [];
      return [
        ...(rights.canSend ? [{ key: 'reply', label: 'Reply', Icon: Reply, onPress: () => handlers.reply(photo) }] : []),
        { key: 'star', label: starredIds.has(messageId) ? 'Unstar' : 'Star', Icon: Star, onPress: () => handlers.toggleStar([photo]) },
        ...(canForwardMessage(photo) ? [{ key: 'forward', label: 'Forward', Icon: Forward, onPress: () => handlers.forward([photo]) }] : []),
        { key: 'delete', label: 'Delete', Icon: Trash2, isDanger: true, onPress: () => setDialog({ kind: 'delete', messages: [photo] }) },
      ];
    };
    return <AlbumViewer messages={dialog.messages} index={dialog.index} actionsOf={actionsOf} onClose={handleClose} />;
  }
  if (dialog.kind === 'location') return <ShareLocationSheet onSend={conversation.sendLocation} onSendName={conversation.sendPlaceName} onClose={handleClose} />;
  if (dialog.kind === 'contact') return <ShareContactSheet onSend={conversation.sendContact} onClose={handleClose} />;
  if (dialog.kind === 'call') return <StartCallSheet chatId={chatId} name={chat?.name ?? ''} onClose={handleClose} />;
  if (dialog.kind === 'groups') return <GroupSwitcherSheet communityId={chat?.communityId ?? ''} communityTitle={chat?.communityTitle ?? ''} chatId={chatId} onClose={handleClose} />;
  if (dialog.kind === 'event') {
    const changed = dialog.message;
    return <NewEventSheet event={changed?.event ?? null} onSave={async (event) => { if (changed) return actions.updateEvent(changed, event); conversation.sendEvent(event); return true; }} onClose={handleClose} />;
  }
  if (dialog.kind === 'delete') {
    const removeAll = (forEveryone: boolean): void => { conversation.handlers.remove(dialog.messages, forEveryone); selection.stop(); };
    return <DeleteMessageModal visible count={dialog.messages.length} onDeleteForMe={() => removeAll(false)} onDeleteForEveryone={isAdmin || dialog.messages.every((message) => message.senderId === userId) ? () => removeAll(true) : undefined} onClose={handleClose} />;
  }

  // From the timeline, so what arrives while it is open shows too.
  const message = timeline.messages.find((current) => current.id === dialog.message.id) ?? dialog.message;
  const personOf = (personId: string): SheetPerson => ({ userId: personId, name: personId === userId ? 'You' : people.get(personId)?.name || 'Someone who left', image: people.get(personId)?.image ?? '' });
  if (dialog.kind === 'readers') {
    const { read, waiting } = splitReaders(members, message);
    const sections = [{ key: 'read', title: 'Read', people: read.map(toReader) }, { key: 'waiting', title: 'Not read yet', people: waiting.map(toPerson) }];
    return <PeopleSectionsSheet title="Read by" sections={sections.filter((section) => section.people.length > 0)} emptyText="Nobody else is in this group." onClose={handleClose} />;
  }
  if (dialog.kind === 'votes') {
    const { poll } = message;
    const sections = (poll?.options ?? []).map((option) => ({
      key: option.id,
      title: option.text,
      people: (poll?.votes[option.id] ?? []).map(personOf),
    }));
    return <PeopleSectionsSheet title="Votes" sections={sections} emptyText="No votes yet." onClose={handleClose} />;
  }
  if (dialog.kind === 'reactions') {
    const sections = Object.entries(message.reactions ?? {}).filter(([, personIds]) => personIds.length > 0).map(([emoji, personIds]) => ({ key: emoji, title: emoji, people: personIds.map(personOf) }));
    return <PeopleSectionsSheet title="Reactions" sections={sections} emptyText="No reactions." onClose={handleClose} />;
  }
  if (dialog.kind === 'responses') {
    const answers = message.event ? peopleByResponse(message.event) : { going: [], maybe: [], no: [] };
    const sections = [{ key: 'going', title: 'Going', people: answers.going.map(personOf) }, { key: 'maybe', title: 'Maybe', people: answers.maybe.map(personOf) }, { key: 'no', title: 'Can\'t go', people: answers.no.map(personOf) }];
    return <PeopleSectionsSheet title="Answers" sections={sections.filter((section) => section.people.length > 0)} emptyText="No answers yet." onClose={handleClose} />;
  }
  if (dialog.kind === 'replies') return <AnnouncementRepliesSheet chatId={chatId} message={message} userId={userId} isAdmin={isAdmin} onClose={handleClose} />;
  if (dialog.kind === 'pin') return <PinDurationSheet onPin={(durationMs) => void conversation.pinFor(message, durationMs)} onClose={handleClose} />;
  if (dialog.kind === 'pollOption') return message.poll ? <PollOptionSheet poll={message.poll} onAdd={(text) => actions.addPollOption(message, text)} onClose={handleClose} /> : null;
  if (dialog.kind === 'cancelEvent') {
    return <CustomModal visible type="danger" title="Cancel this event?" message="Everyone sees that it is cancelled, and nobody can answer any more. This cannot be undone." confirmText="Cancel event" cancelText="Keep it" onConfirm={() => { void actions.cancelEvent(message); handleClose(); }} onClose={handleClose} />;
  }
  return (
    <ReportPostModal
      visible
      onClose={handleClose}
      target={{
        contentType: 'message',
        targetId: message.id,
        reportedUserId: message.senderId || undefined,
        chatId,
        // The website address, which is where reports are reviewed.
        routePath: chat ? groupChatPath(chat.communityId, chatId) : `/communities/chat/${chatId}`,
        previewText: describeGroupMessage(message),
        label: 'message',
      }}
    />
  );
}

