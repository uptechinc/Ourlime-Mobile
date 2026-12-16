export type IdentityReviewFilter = 'all' | 'verified' | 'pending' | 'unverified';

export const IDENTITY_REVIEW_OPTIONS = [
    { value: 'all', label: 'All' },
    { value: 'verified', label: 'ID verified' },
    { value: 'pending', label: 'Waiting on approval' },
    { value: 'unverified', label: 'ID unverified' },
] satisfies { value: IdentityReviewFilter; label: string }[];

export function getIdentityReviewStatus(user: { isAuthenticated?: boolean; verificationStatus?: string | null }): Exclude<IdentityReviewFilter, 'all'> {
    if (user.verificationStatus === 'pending') return 'pending';
    return user.isAuthenticated ? 'verified' : 'unverified';
}

export function getIdentityReviewLabel(status: IdentityReviewFilter): string {
    return IDENTITY_REVIEW_OPTIONS.find(option => option.value === status)?.label ?? 'All';
}
