import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import { communityChatsRoute, groupChatRoute } from '@/lib/navigation/groupChatRoutes';
import { groupChatErrorMessage, groupChatService, isGroupChatRefusal } from '@/lib/services/GroupChatService';
import type { GroupChatInvitePreview } from '@/lib/types/groupChat';

type GroupChatInviteState = {
  preview: GroupChatInvitePreview | null;
  errorMessage: string | null;
  /** False for a link that no longer works: trying again cannot help. */
  canRetry: boolean;
  isJoining: boolean;
  reload: () => Promise<void>;
  /** Joins, or just opens it for someone who is already in. The invitation is replaced, so Back does not return to it. */
  join: () => Promise<void>;
};

/** What an invite link leads to, and joining it. */
export function useGroupChatInvite(token: string): GroupChatInviteState {
  const router = useRouter();
  const [preview, setPreview] = useState<GroupChatInvitePreview | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(true);
  const [isJoining, setIsJoining] = useState(false);

  const reload = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    try {
      setPreview(await groupChatService.call<'preview_invite'>({ action: 'preview_invite', token }));
    } catch (error: unknown) {
      setCanRetry(!isGroupChatRefusal(error));
      setErrorMessage(groupChatErrorMessage(error, 'Could not open this invite. Try again.'));
    }
  }, [token]);
  useEffect(() => { void reload(); }, [reload]);

  return {
    preview,
    errorMessage,
    canRetry,
    isJoining,
    reload,
    join: async () => {
      if (!preview || isJoining) return;
      setIsJoining(true);
      try {
        const { communityId, chatId } = preview.alreadyMember ? preview : await groupChatService.call<'accept_invite'>({ action: 'accept_invite', token });
        router.replace(chatId ? groupChatRoute(chatId) : communityId ? communityChatsRoute(communityId) : '/(tabs)/Chat');
      } catch (error: unknown) {
        toast.error(groupChatErrorMessage(error, 'Could not join. Try again.'));
        setIsJoining(false);
      }
    },
  };
}
