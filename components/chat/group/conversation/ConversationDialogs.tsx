import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';
import { getLocalStickerSource } from '@/assets/images/stickers/stickerMap';
import ChatVideoViewer from '@/components/chat/ChatVideoViewer';
import { DocumentPreviewModal } from '@/components/chat/DocumentPreviewModal';
import ForwardSheet from '@/components/chat/group/conversation/ForwardSheet';
import MakeTaskSheet from '@/components/chat/group/conversation/MakeTaskSheet';
import NewPollSheet from '@/components/chat/group/conversation/NewPollSheet';
import PeopleSectionsSheet, { type SheetPerson } from '@/components/chat/group/conversation/PeopleSectionsSheet';
import { describeGroupMessage, splitReaders } from '@/components/chat/group/conversation/conversationRules';
import type { Conversation } from '@/components/chat/group/conversation/useConversation';
import ReportPostModal from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/ReportPostModal';
import type { Attachment } from '@/lib/messaging/MessagingService';
import { chatFileShareService } from '@/lib/services/ChatFileShareService';
import { groupChatPath, type GroupChatMember } from '@/lib/types/groupChat';

type ConversationDialogsProps = { chatId: string; userId: string; conversation: Conversation };

const toPerson = (member: GroupChatMember): SheetPerson => ({ userId: member.userId, name: member.name, image: member.profileImage });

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
  const { dialog, setDialog, chat, members, people, timeline, sendPoll, shareTask } = conversation;
  const handleClose = (): void => setDialog(null);
  if (!dialog) return null;

  if (dialog.kind === 'forward') return <ForwardSheet message={dialog.message} userId={userId} chatId={chatId} onClose={handleClose} />;
  if (dialog.kind === 'task') return <MakeTaskSheet message={dialog.message} userId={userId} onCreated={shareTask} onClose={handleClose} />;
  if (dialog.kind === 'poll') return <NewPollSheet onSend={sendPoll} onClose={handleClose} />;
  if (dialog.kind === 'image') return <ImageViewer url={dialog.url} onClose={handleClose} />;
  if (dialog.kind === 'video') return <ChatVideoViewer url={dialog.attachment.url} title={dialog.attachment.fileName} onClose={handleClose} onSave={() => void saveVideo(dialog.attachment)} />;
  if (dialog.kind === 'document') return <DocumentPreviewModal visible attachment={dialog.attachment} onClose={handleClose} />;

  const { message } = dialog;
  if (dialog.kind === 'readers') {
    const { read, waiting } = splitReaders(members, message);
    const sections = [{ key: 'read', title: 'Read', people: read.map(toPerson) }, { key: 'waiting', title: 'Not read yet', people: waiting.map(toPerson) }];
    return <PeopleSectionsSheet title="Read by" sections={sections.filter((section) => section.people.length > 0)} emptyText="Nobody else is in this group." onClose={handleClose} />;
  }
  if (dialog.kind === 'votes') {
    // From the timeline, so votes that arrive while it is open show too.
    const poll = (timeline.messages.find((current) => current.id === message.id) ?? message).poll;
    const sections = (poll?.options ?? []).map((option) => ({
      key: option.id,
      title: option.text,
      people: (poll?.votes[option.id] ?? []).map((voterId): SheetPerson => ({ userId: voterId, name: people.get(voterId)?.name || 'Someone who left', image: people.get(voterId)?.image ?? '' })),
    }));
    return <PeopleSectionsSheet title="Votes" sections={sections} emptyText="No votes yet." onClose={handleClose} />;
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
