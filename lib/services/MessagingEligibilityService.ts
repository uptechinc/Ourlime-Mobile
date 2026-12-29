import { apiService } from '@/lib/services/ApiService';

export type MessagingEligibility = { allowed: true } | { allowed: false; message: string };

type EligibilityResponse = { status: 'success' | 'error'; allowed?: boolean; message?: string };

/**
 * Asks the web server whether the signed-in member may start a direct message with a peer (blocks, and the
 * friends-only rule for members under 18 or with no birth date). If the check itself fails, the chat opens and
 * the send path still enforces the rules.
 */
class MessagingEligibilityService {
  public async check(peerId: string): Promise<MessagingEligibility> {
    try {
      const response = await apiService.request<EligibilityResponse>(
        `/api/messaging/eligibility?peerId=${encodeURIComponent(peerId)}`,
        { method: 'GET', authenticated: true, timeoutMs: 8_000, availabilityImpact: 'request-only', keepSignedInOn401: true },
      );
      if (response.status === 'success' && response.allowed === false) {
        return { allowed: false, message: response.message || 'You can’t message this member right now.' };
      }
      return { allowed: true };
    } catch (error) {
      console.warn('[MessagingEligibilityService.check] Error:', error instanceof Error ? error.message : error);
      return { allowed: true };
    }
  }

  /** The plain reason a send was refused (blocked, friends only, no new messages), or null when it failed for another reason. */
  public async refusalReason(error: unknown, peerId: string): Promise<string | null> {
    const text = error instanceof Error ? error.message : String(error);
    if (!/permission|insufficient/i.test(text)) return null;
    const result = await this.check(peerId);
    return result.allowed ? null : result.message;
  }
}

export const messagingEligibilityService = new MessagingEligibilityService();
