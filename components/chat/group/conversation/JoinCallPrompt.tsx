import { useEffect, useState } from 'react';
import { toast } from 'sonner-native';
import CustomModal from '@/components/ui/CustomModal';
import { callKind } from '@/lib/calls/groupCallRules';
import { groupCallService } from '@/lib/services/GroupCallService';
import { useGroupCallStore } from '@/lib/store/useGroupCallStore';
import type { GroupOngoingCall } from '@/lib/types/groupChat';

/** The chat saved on the phone shows first and knows of no call, so the live one gets this long to follow. */
const CALL_WAIT_MS = 5_000;

type JoinCallPromptProps = { chatId: string; name: string; /** The call that goes on now, if any. */ call: GroupOngoingCall | null };

/** After a tap on a call's notification: join it, or hear that it is over. Use a new `key` for each tap. */
export default function JoinCallPrompt({ chatId, name, call }: JoinCallPromptProps) {
  const [isDone, setIsDone] = useState(false);
  const isJoined = useGroupCallStore((state) => state.call?.chatId === chatId);
  const isWaiting = !isDone && !isJoined && call === null;

  useEffect(() => {
    if (!isWaiting) return;
    const timer = setTimeout(() => {
      setIsDone(true);
      toast('This call has ended.');
    }, CALL_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isWaiting]);

  if (isDone || isJoined || !call) return null;
  const join = (): void => {
    setIsDone(true);
    groupCallService.open({ action: 'join_call', chatId, name, isVideo: call.isVideo });
  };
  return (
    <CustomModal
      visible type="info" title={`Join the ${callKind(call.isVideo)}?`} message={`${call.startedByName} started it in ${name}.`}
      confirmText="Join" cancelText="Not now" onConfirm={join} onClose={() => setIsDone(true)}
    />
  );
}
