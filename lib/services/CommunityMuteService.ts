import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthService } from '@/lib/services/AuthService';
import { groupChatResourceService } from '@/lib/services/GroupChatResourceService';
import { ownMutesOf, planUnmuteAll, type OwnMutes } from '@/lib/messaging/communityMute';
import type { CommunityChatItem } from '@/lib/messaging/chatList';

const keyOf = (communityId: string): string => `community-own-mutes:${AuthService.getInstance().getCurrentUser()?.uid ?? ''}:${communityId}`;

/** Muting all chats of a Community, without losing the mutes somebody set on single chats. Kept on this phone. */
class CommunityMuteService {
  public async muteAll(communityId: string, items: readonly CommunityChatItem[], mutedUntil: number): Promise<void> {
    await AsyncStorage.setItem(keyOf(communityId), JSON.stringify(ownMutesOf(items)));
    await groupChatResourceService.setPreferences(items.map((item) => item.chat.chatId), { mutedUntil });
  }

  /** Answers the names of the chats that stay muted, because they were muted on their own before. */
  public async unmuteAll(communityId: string, items: readonly CommunityChatItem[]): Promise<string[]> {
    const { unmute, keep } = planUnmuteAll(items, await this.readOwnMutes(communityId), Date.now());
    await Promise.all([
      groupChatResourceService.setPreferences(unmute, { mutedUntil: 0 }),
      ...keep.map(({ chatId, mutedUntil }) => groupChatResourceService.setPreferences([chatId], { mutedUntil })),
    ]);
    await AsyncStorage.removeItem(keyOf(communityId));
    return keep.map((chat) => chat.name);
  }

  private async readOwnMutes(communityId: string): Promise<OwnMutes> {
    try {
      const saved: unknown = JSON.parse(await AsyncStorage.getItem(keyOf(communityId)) ?? '{}');
      return Object.fromEntries(Object.entries(saved ?? {}).filter((entry): entry is [string, number] => typeof entry[1] === 'number'));
    } catch (error: unknown) {
      console.warn('[CommunityMuteService.readOwnMutes] Error:', error instanceof Error ? error.message : 'unreadable');
      return {};
    }
  }
}

export const communityMuteService = new CommunityMuteService();
