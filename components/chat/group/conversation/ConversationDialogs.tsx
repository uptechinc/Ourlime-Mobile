import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';
import { getLocalStickerSource } from '@/assets/images/stickers/stickerMap';
import ChatVideoViewer from '@/components/chat/ChatVideoViewer';
import { DeleteMessageModal } from '@/components/chat/DeleteMessageModal';
import { DocumentPreviewModal } from '@/components/chat/DocumentPreviewModal';
import StartCallSheet from '@/components/chat/group/conversation/StartCallSheet';
import AlbumViewer from '@/components/chat/group/conversation/AlbumViewer';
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
import { describeGroupMessage, formatReadTime, splitReaders } from '@/components/chat/group/conversation/conversationRules';
import type { Conversation } from '@/components/chat/group/conversation/useConversation';
import ReportPostModal from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/ReportPostModal';
import CustomModal from '@/components/ui/CustomModal';
import { peopleByResponse } from '@/lib/chat/groupMessageFeatures';
import type { Attachment } from '@/lib/messaging/MessagingService';
import { chatFileShareService } from '@/lib/services/ChatFileShareService';
import { groupChatPath, type GroupChatMember } from '@/lib/types/groupChat';

type ConversationDialogsProps = { chatId: string; userId: string; conversation: Conversation };

const toPerson = (member: GroupChatMember): SheetPerson => ({ userId: member.userId, name: member.name, image: member.profileImage });
const toReader = (member: GroupChatMember): SheetPerson => ({ ...toPerson(member), detail: `Last read ${formatReadTime(member.lastReadAt)}` });

async function saveVideo({ url, fileName, fileType }: Attachment): Promise<void> {
  try {
    await chatFileShareService.share(url, fileName, fileType);
  } catch (error: unknown) {
    console.error('[ConversationDialogs.saveVideo] Error:', error);
    toast.error('The video could not be saved.');
  }
}

/** The one window open over the conversation. */
export default function ConversationDialogs({ chatId, userId, conversation }: ConversationDialogsProps) {
  const { dialog, setDialog, chat, members, people, timeline, sendPoll, shareTask, actions, isAdmin, selection } = conversation;
  const handleClose = (): void => setDialog(null);
  if (!dialog) return null;

  if (dialog.kind === 'forward') return <ForwardSheet messages={dialog.messages} userId={userId} chatId={chatId} onClose={handleClose} />;
  if (dialog.kind === 'task') return <MakeTaskSheet message={dialog.message} userId={userId} onCreated={shareTask} onClose={handleClose} />;
  if (dialog.kind === 'poll') return <NewPollSheet onSend={sendPoll} onClose={handleClose} />;
  if (dialog.kind === 'image') return <ImageViewer url={dialog.url} onClose={handleClose} />;
  if (dialog.kind === 'video') return <ChatVideoViewer url={dialog.attachment.url} title={dialog.attachment.fileName} onClose={handleClose} onSave={() => void saveVideo(dialog.attachment)} />;
  if (dialog.kind === 'document') return <DocumentPreviewModal visible attachment={dialog.attachment} onClose={handleClose} />;

  if (dialog.kind === 'album') return <AlbumViewer messages={dialog.messages} index={dialog.index} onSaveVideo={(attachment) => void saveVideo(attachment)} onClose={handleClose} />;
  if (dialog.kind === 'location') return <ShareLocationSheet onSend={conversation.sendLocation} onClose={handleClose} />;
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

function ImageViewer({ url, onClose }: { url: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent statusBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View accessibilityViewIsModal style={styles.viewer}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <ExpoImage accessibilityLabel="Photo" pointerEvents="none" source={getLocalStickerSource(url) ?? { uri: url }} style={styles.image} contentFit="contain" cachePolicy="memory-disk" transition={0} />
        <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={onClose} style={[styles.close, { top: insets.top + 8 }]}><X size={26} color="#ffffff" /></Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  viewer: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.92)' },
  image: { width: '100%', height: '80%' },
  close: { position: 'absolute', right: 12, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
