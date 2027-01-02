import { useEffect, useState } from 'react';
import type { BusinessPeer } from '@/lib/messaging/businessChats';
import { AuthService } from '@/lib/services/AuthService';

const authService = AuthService.getInstance();

/** Who a business chat is with: the name saved in the chat, otherwise looked up. Null while that is not known. */
export function useBusinessPeer(peerId: string, saved: BusinessPeer | null): BusinessPeer | null {
  const [found, setFound] = useState<{ peerId: string; peer: BusinessPeer } | null>(null);
  const hasName = saved !== null;
  useEffect(() => {
    if (!peerId || hasName) return;
    let isCurrent = true;
    void authService.getUserProfileIfAvailable(peerId).then((profile) => {
      if (isCurrent && profile) setFound({ peerId, peer: { firstName: profile.firstName ?? '', lastName: profile.lastName ?? '', userName: profile.userName ?? '' } });
    }).catch((error: unknown) => {
      console.warn('[useBusinessPeer] Error:', error instanceof Error ? error.message : 'Unknown error');
    });
    return () => { isCurrent = false; };
  }, [hasName, peerId]);
  return saved ?? (found?.peerId === peerId ? found.peer : null);
}
