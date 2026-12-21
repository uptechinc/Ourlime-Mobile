import { useEffect, useRef } from 'react';
import { messagingEligibilityService } from '@/lib/services/MessagingEligibilityService';

/**
 * Checks once, when a chat opens, whether the member may message this peer (from any entry point: profile, chat
 * list, notifications). When they can't, `onRefused` receives the plain reason so the screen can explain it
 * before they type anything.
 */
export function useMessagingEligibilityNotice(peerId: string | undefined, onRefused: (message: string) => void): void {
  const onRefusedRef = useRef(onRefused);
  onRefusedRef.current = onRefused;
  useEffect(() => {
    if (!peerId) return;
    let active = true;
    void messagingEligibilityService.check(peerId).then((result) => {
      if (active && !result.allowed) onRefusedRef.current(result.message);
    });
    return () => { active = false; };
  }, [peerId]);
}

/** True for the Firestore refusal a send gets when the rules turn it down. */
export function isPermissionRefusal(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return /permission|insufficient/i.test(text);
}
