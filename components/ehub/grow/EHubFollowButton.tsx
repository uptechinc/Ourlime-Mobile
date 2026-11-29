import { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Check, Heart } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useEHubProviderGrow } from '@/lib/hooks/ehub/useEHubGrow';
import { eHubGrowService } from '@/lib/services/EHubGrowService';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';

/**
 * The website's EHubFollowButton: follow a storefront (explicit opt-in; EHUB_GROW_SHOWCASES). Following only adds it to
 * the member's Following list; nothing is sent to them and the owner sees a count, never names. Renders nothing while
 * the feature is off, for the storefront's owner, or while the profile's Grow data is unavailable.
 */
export default function EHubFollowButton({ providerId }: { providerId: string }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { enabled, isLoading, data, isSignedIn, setFollowing, error } = useEHubProviderGrow(providerId);
  const [isWorking, setIsWorking] = useState(false);
  const [notice, setNotice] = useState('');

  if (!enabled || error || (!isLoading && data?.isOwner)) return null;
  if (!isLoading && !isSignedIn) {
    return <SellerButton compact variant="secondary" label="Sign in to follow" icon={<Heart size={16} color={colors.text} />} onPress={() => router.push('/(auth)/login')} />;
  }
  const following = data?.following === true;

  const toggle = async (): Promise<void> => {
    if (isWorking) return;
    setIsWorking(true);
    setNotice('');
    try {
      const result = await eHubGrowService.setFollow(following ? 'unfollow' : 'follow', { providerId });
      setFollowing(result.following);
      setNotice(result.following ? 'Following. You can unfollow at any time.' : 'You no longer follow this storefront.');
    } catch (toggleError: unknown) {
      console.error('[EHubFollowButton.toggle] Error:', toggleError instanceof Error ? toggleError.message : 'Unknown error');
      setNotice(toggleError instanceof Error && toggleError.message ? toggleError.message : 'Unable to update this follow.');
    } finally {
      setIsWorking(false);
    }
  };

  return <View accessibilityHint="Following adds this storefront to your Following list. You will not get marketing messages.">
    <SellerButton compact variant={following ? 'secondary' : 'primary'} label={following ? 'Following' : 'Follow'}
      icon={following ? <Check size={16} color={colors.text} /> : <Heart size={16} color="#ffffff" />}
      isLoading={isWorking} disabled={isLoading || !data} onPress={() => void toggle()} />
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedText, fontSize: 12, marginTop: 4 }}>{notice}</Text> : null}
  </View>;
}
