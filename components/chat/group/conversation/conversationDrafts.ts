import type { PickedMention } from '@/components/chat/group/conversation/mentionRules';
import { localCacheService } from '@/lib/services/LocalCacheService';

export type SavedDraft = { text: string; mentions: PickedMention[] };

const DRAFTS = 'groupChatDrafts';
const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Unsent text of community chats, kept on this phone per person and chat. */
class ConversationDrafts {
  public async load(userId: string, chatId: string): Promise<SavedDraft | null> {
    const saved = await localCacheService.read<SavedDraft>(userId, DRAFTS, chatId).catch(() => null);
    return saved && !saved.isExpired ? saved.data : null;
  }

  public async save(userId: string, chatId: string, draft: SavedDraft): Promise<void> {
    try {
      if (draft.text.trim()) await localCacheService.write(userId, DRAFTS, chatId, draft, { expiresAt: Date.now() + DRAFT_TTL_MS });
      else await localCacheService.remove(userId, DRAFTS, chatId);
    } catch (error: unknown) {
      console.warn('[ConversationDrafts.save] Error:', error instanceof Error ? error.message : 'draft not saved');
    }
  }
}

export const conversationDrafts = new ConversationDrafts();
