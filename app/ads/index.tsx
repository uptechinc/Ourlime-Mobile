import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { ExternalLink, Megaphone, Pause, Play } from 'lucide-react-native';
import { adsRoutes } from '@/components/ads/adsRoutes';
import { ADS_GREEN, AdsButton, AdsCard, AdsCheckLine, AdsChip, AdsEmptyState, AdsErrorState, AdsHeading, AdsNotice, AdsScreen, AdsStat, AdsTabs, type AdsTone } from '@/components/ads/AdsUi';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { OURLIME_SITE_URL } from '@/lib/constants/site';
import { AD_STATUS_LABELS, adPilotService, formatAdCount, type AdCampaignSummary, type AdDisplayStatus } from '@/lib/services/AdPilotService';

const STATUS_TONES: Record<AdDisplayStatus, AdsTone> = {
  draft: 'neutral', submitted: 'info', changes_requested: 'warning', rejected: 'danger', approved: 'success',
  scheduled: 'success', paused: 'neutral', removed: 'danger', completed: 'neutral',
};

type AdsTab = 'campaigns' | 'marketplace';

const TABS: { value: AdsTab; label: string }[] = [
  { value: 'campaigns', label: 'Campaigns' },
  { value: 'marketplace', label: 'Marketplace' },
];

/**
 * Ourlime Ads (website /ads): the member's Sponsored posts (advertising pilot, free) and the ads marketplace hub.
 * During the pilot, Sponsored posts are created and edited on the website; the app lists them and can pause or resume.
 */
export default function AdsRoute() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [activeTab, setActiveTab] = useState<AdsTab>('campaigns');
  const [campaigns, setCampaigns] = useState<AdCampaignSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setCampaigns(await adPilotService.listCampaigns());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load your campaigns.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const handleCreateAd = (): void => { void openBrowserAsync(`${OURLIME_SITE_URL}/ads/create`); };
  const handleEdit = (campaign: AdCampaignSummary): void => { void openBrowserAsync(`${OURLIME_SITE_URL}/ads/create?id=${encodeURIComponent(campaign.id)}`); };
  const handleToggle = async (campaign: AdCampaignSummary): Promise<void> => {
    setBusyId(campaign.id);
    setError('');
    try {
      await adPilotService.act(campaign.status === 'paused' ? 'resume' : 'pause', campaign.id);
      await load();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Could not update the campaign.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdsScreen title="Ourlime Ads" refreshing={isRefreshing} onRefresh={() => { setIsRefreshing(true); void load(); }} onBackPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ padding: 10, borderRadius: 14, backgroundColor: colors.successSurface }}>
          <Megaphone size={24} color={ADS_GREEN} />
        </View>
        <View style={{ flex: 1 }}>
          <AdsHeading title="Ourlime Ads" subtitle="Sponsored posts for local businesses, in the home feed" />
        </View>
      </View>
      <AdsButton label="Create Sponsored post" icon={<ExternalLink size={16} color="#ffffff" />} onPress={handleCreateAd} />
      <AdsTabs tabs={TABS} value={activeTab} onChange={setActiveTab} />

      {activeTab === 'campaigns' ? (
        <>
          <AdsNotice tone="info" title="Pilot" message="Sponsored posts are free while we test them. Each one is reviewed before it runs and is shown to adult members at most 3 times a day. You create and edit them on the website." />
          {error ? <AdsErrorState message={error} onRetry={() => void load()} /> : null}
          {isLoading ? (
            <AdsCard><Text style={{ fontSize: 14, color: colors.mutedText }}>Loading your campaigns…</Text></AdsCard>
          ) : campaigns.length === 0 && !error ? (
            <AdsCard title="Your Sponsored posts">
              <AdsEmptyState
                icon={<Megaphone size={30} color={colors.mutedText} />}
                title="No Sponsored posts yet"
                message="Create one on the website to reach members in the home feed."
                actionLabel="Create on the website"
                onAction={handleCreateAd}
              />
            </AdsCard>
          ) : campaigns.map((campaign) => (
            <AdsCard key={campaign.id}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Image source={{ uri: campaign.creative.imageUrl }} accessibilityLabel={campaign.creative.imageAlt} contentFit="cover" style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: colors.control }} />
                <View style={{ flex: 1, gap: 4 }}>
                  <AdsChip label={AD_STATUS_LABELS[campaign.displayStatus]} tone={STATUS_TONES[campaign.displayStatus]} />
                  <Text numberOfLines={2} style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>{campaign.creative.headline}</Text>
                  <Text style={{ fontSize: 12, color: colors.mutedText }}>{new Date(campaign.startsAt).toLocaleDateString()} – {new Date(campaign.endsAt).toLocaleDateString()}</Text>
                </View>
              </View>
              {campaign.review?.reason && campaign.status !== 'approved' ? <AdsNotice tone="warning" title="Reviewer" message={campaign.review.reason} /> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <View style={{ flexBasis: '47%', flexGrow: 1 }}><AdsStat label="Times shown" value={formatAdCount(campaign.stats.impressions)} /></View>
                <View style={{ flexBasis: '47%', flexGrow: 1 }}><AdsStat label="People reached" value={formatAdCount(campaign.stats.reach)} /></View>
                <View style={{ flexBasis: '47%', flexGrow: 1 }}><AdsStat label="Clicks" value={formatAdCount(campaign.stats.clicks)} /></View>
                <View style={{ flexBasis: '47%', flexGrow: 1 }}><AdsStat label="Hidden" value={formatAdCount(campaign.stats.hides)} /></View>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {campaign.displayStatus !== 'completed' && (campaign.status === 'approved' || campaign.status === 'paused') ? (
                  <AdsButton
                    label={campaign.status === 'paused' ? 'Resume' : 'Pause'}
                    variant={campaign.status === 'paused' ? 'primary' : 'secondary'}
                    loading={busyId === campaign.id}
                    icon={campaign.status === 'paused' ? <Play size={16} color="#ffffff" /> : <Pause size={16} color={colors.text} />}
                    onPress={() => void handleToggle(campaign)}
                    style={{ flex: 1 }}
                  />
                ) : null}
                {campaign.status !== 'removed' && campaign.status !== 'submitted' && campaign.displayStatus !== 'completed' ? (
                  <AdsButton label="Edit on website" variant="secondary" onPress={() => handleEdit(campaign)} style={{ flex: 1 }} />
                ) : null}
              </View>
            </AdsCard>
          ))}
        </>
      ) : (
        <>
          <AdsCard title="Ads Marketplace" subtitle="Buy ad space from hosts or offer your own ad space">
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <AdsButton label="Browse Offers" variant="secondary" onPress={() => router.push(adsRoutes.browse)} style={{ flex: 1 }} />
              <AdsButton label="Become a Host" onPress={() => router.push(adsRoutes.becomeHost)} style={{ flex: 1 }} />
            </View>
          </AdsCard>
          <AdsCard title="I want to advertise">
            <Text style={{ fontSize: 14, color: colors.secondaryText, lineHeight: 20 }}>Browse verified hosts offering ad space on websites, social media, or physical locations.</Text>
            <AdsCheckLine text="Browse verified hosts" />
            <AdsCheckLine text="Book ad placements" />
            <AdsCheckLine text="Track delivery & reviews" />
            <AdsButton label="Browse Ad Offers" onPress={() => router.push(adsRoutes.browse)} />
          </AdsCard>
          <AdsCard title="I want to offer ad space">
            <Text style={{ fontSize: 14, color: colors.secondaryText, lineHeight: 20 }}>Monetize your platform by offering ad space to businesses and brands.</Text>
            <AdsCheckLine text="Create ad offers" />
            <AdsCheckLine text="Manage bookings" />
            <AdsCheckLine text="Earn commission" />
            <AdsButton label="Become a Host" onPress={() => router.push(adsRoutes.becomeHost)} />
          </AdsCard>
          <AdsCard title="My Marketplace Activity">
            <AdsCard onPress={() => router.push(adsRoutes.myBookings)} style={{ padding: 14, gap: 4 }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>My Bookings</Text>
              <Text style={{ fontSize: 13, color: colors.mutedText }}>View and manage your ad bookings</Text>
            </AdsCard>
            <AdsCard onPress={() => router.push(adsRoutes.myOffers)} style={{ padding: 14, gap: 4 }}>
              <Text style={{ fontSize: 15, fontWeight: '800', color: colors.text }}>My Offers</Text>
              <Text style={{ fontSize: 13, color: colors.mutedText }}>Manage your ad offers as a host</Text>
            </AdsCard>
          </AdsCard>
        </>
      )}
    </AdsScreen>
  );
}
