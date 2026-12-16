export const PREMIUM_TRIAL_PATH = 'entitlements/premiumTrial';

export function hasActivePremiumTrial(expiresAtMs: number | null | undefined, nowMs = Date.now()): boolean {
    return typeof expiresAtMs === 'number' && Number.isFinite(expiresAtMs) && expiresAtMs > nowMs;
}
