import { localCacheService } from '@/lib/services/LocalCacheService';

const DRAFTS = 'directChatDrafts';
const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Unsent text of 1:1 chats, kept on this phone per person and friend. */
export class DirectDraftService {
  private static instance: DirectDraftService;

  public static getInstance(): DirectDraftService {
    return this.instance ??= new DirectDraftService();
  }

  public async load(userId: string, friendId: string): Promise<string> {
    const saved = await localCacheService.read<{ text: string }>(userId, DRAFTS, friendId).catch(() => null);
    return saved && !saved.isExpired && typeof saved.data.text === 'string' ? saved.data.text : '';
  }

  public async save(userId: string, friendId: string, text: string): Promise<void> {
    try {
      if (text.trim()) await localCacheService.write(userId, DRAFTS, friendId, { text }, { expiresAt: Date.now() + DRAFT_TTL_MS });
      else await localCacheService.remove(userId, DRAFTS, friendId);
    } catch (error: unknown) {
      console.warn('[DirectDraftService.save] Error:', error instanceof Error ? error.message : 'draft not saved');
    }
  }
}

export const directDraftService = DirectDraftService.getInstance();
