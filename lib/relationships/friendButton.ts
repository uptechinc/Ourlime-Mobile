import type { FriendshipDirection } from '@/lib/services/RelationshipService';

export type FriendButton = { label: string; accessibilityLabel: string; tone: 'primary' | 'waiting' | 'friend' | 'neutral' };

/** Blank until the friendship is known; when it can't be read, the profile is the safe place to go. */
export function friendButton(direction: FriendshipDirection | null, hasError: boolean, name: string): FriendButton {
  if (direction === 'accepted') return { label: 'Friends', accessibilityLabel: `${name} is your friend. View profile`, tone: 'friend' };
  if (direction === 'outgoing') return { label: 'Requested', accessibilityLabel: `Cancel friend request to ${name}`, tone: 'waiting' };
  if (direction === 'incoming') return { label: 'Accept', accessibilityLabel: `Accept friend request from ${name}`, tone: 'primary' };
  if (direction === 'none') return { label: 'Add Friend', accessibilityLabel: `Add ${name} as a friend`, tone: 'primary' };
  return hasError
    ? { label: 'View Profile', accessibilityLabel: `View ${name}'s profile`, tone: 'neutral' }
    : { label: '', accessibilityLabel: 'Checking friendship', tone: 'neutral' };
}
