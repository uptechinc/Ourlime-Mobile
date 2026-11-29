import { useEffect, useState } from 'react';
import type { NeedsAttentionSection } from '@/lib/helpers/needsAttentionLinks';
import { needsAttentionService } from '@/lib/services/NeedsAttentionService';

export type NeedsAttentionState = { status: 'loading' } | { status: 'ready'; sections: NeedsAttentionSection[] };
type KeyedState = { userId: string; state: NeedsAttentionState };

/** Home's Needs attention sections for this account. A failure is quiet: logged, and the section shows nothing. */
export function useNeedsAttention(userId: string | null): NeedsAttentionState {
  const [current, setCurrent] = useState<KeyedState | null>(() => {
    const cached = userId ? needsAttentionService.peek(userId) : null;
    return userId && cached ? { userId, state: { status: 'ready', sections: cached } } : null;
  });

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    needsAttentionService.load(userId)
      .then((sections) => { if (!cancelled) setCurrent({ userId, state: { status: 'ready', sections } }); })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn('[useNeedsAttention] Error:', error instanceof Error ? error.message : 'Unknown error');
        setCurrent({ userId, state: { status: 'ready', sections: [] } });
      });
    return () => { cancelled = true; };
  }, [userId]);

  if (!userId) return { status: 'ready', sections: [] };
  return current?.userId === userId ? current.state : { status: 'loading' };
}
