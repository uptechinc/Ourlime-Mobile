import { useState } from 'react';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import CustomModal from '@/components/ui/CustomModal';
import { CommunityService } from '@/lib/services/CommunityService';
import type { GroupChatHome } from '@/lib/types/groupChat';

type LeaveCommunityModalProps = { visible: boolean; home: GroupChatHome; onOpenTab: (tab: 'about') => void; onClose: () => void };

const CONSEQUENCES = [
  'You leave its Announcements and all your groups in it.',
  'You stop getting its messages and posts.',
  'What you wrote stays for the others.',
  'To come back, join again or ask for an invite.',
].join('\n');

/** Says what leaving a Community takes away before doing it. An owner hands it over first. */
export default function LeaveCommunityModal({ visible, home, onOpenTab, onClose }: LeaveCommunityModalProps) {
  const router = useRouter();
  const [isLeaving, setIsLeaving] = useState(false);
  const leave = async (): Promise<void> => {
    if (isLeaving) return;
    setIsLeaving(true);
    onClose();
    try {
      await CommunityService.getInstance().leaveCommunity(home.communityId, home.memberCount);
      toast.success(`You left ${home.title}`);
      router.replace('/(tabs)/Chat');
    } catch (error: unknown) {
      console.error('[LeaveCommunityModal.leave] Error:', error);
      toast.error('You could not leave. Try again.');
      setIsLeaving(false);
    }
  };
  if (home.viewerRole === 'owner') {
    return (
      <CustomModal
        visible={visible} type="info" title="You own this Community" message={`To leave ${home.title}, hand it over to one of its admins first. That is under About on its page.`}
        confirmText="Hand over" cancelText="Close" onClose={onClose}
        onConfirm={() => { onClose(); onOpenTab('about'); }}
      />
    );
  }
  return <CustomModal visible={visible} type="danger" title={`Leave ${home.title}?`} message={CONSEQUENCES} confirmText="Leave" cancelText="Cancel" onConfirm={() => void leave()} onClose={onClose} />;
}
