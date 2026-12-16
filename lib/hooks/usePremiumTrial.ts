import { useEffect, useState } from 'react';
import { doc, onSnapshot, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import { hasActivePremiumTrial, PREMIUM_TRIAL_PATH } from '@/lib/premium/premiumTrial';

const MAX_TIMER_MS = 2_147_483_647;

export function usePremiumTrial(userId: string | null | undefined): number | null {
    const [trial, setTrial] = useState<{ userId: string; expiresAtMs: number } | null>(null);
    useEffect(() => {
        if (!userId) return;
        return onSnapshot(doc(db, 'users', userId, PREMIUM_TRIAL_PATH), { includeMetadataChanges: true }, snapshot => {
            const expiry: unknown = snapshot.get('expiresAt');
            setTrial(!snapshot.metadata.fromCache && snapshot.get('status') === 'premium_trial' && expiry instanceof Timestamp
                ? { userId, expiresAtMs: expiry.toMillis() }
                : null);
        }, () => setTrial(null));
    }, [userId]);

    useEffect(() => {
        if (!trial) return;
        let timer: ReturnType<typeof setTimeout>;
        function scheduleExpiry(expiresAtMs: number) {
            const remaining = expiresAtMs - Date.now();
            if (remaining <= 0) {
                setTrial(current => current === trial ? null : current);
                return;
            }
            timer = setTimeout(() => scheduleExpiry(expiresAtMs), Math.min(remaining, MAX_TIMER_MS));
        }
        scheduleExpiry(trial.expiresAtMs);
        return () => clearTimeout(timer);
    }, [trial]);

    return trial && trial.userId === userId && hasActivePremiumTrial(trial.expiresAtMs) ? trial.expiresAtMs : null;
}
