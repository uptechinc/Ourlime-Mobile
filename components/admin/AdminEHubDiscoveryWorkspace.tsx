import { useState } from 'react';
import { View } from 'react-native';
import AdminScreen from '@/components/admin/AdminScreen';
import AdminState from '@/components/admin/AdminState';
import AdminToolbar from '@/components/admin/AdminToolbar';
import EHubSellerCategoryReview from '@/components/admin/ehub/EHubSellerCategoryReview';
import EHubSponsorshipManager from '@/components/admin/ehub/EHubSponsorshipManager';
import { space } from '@/lib/admin/adminTokens';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';

type DiscoveryTab = 'categories' | 'sponsorships';

/** Seller category names waiting for approval, and sponsored storefronts. Each part is behind its own E-Hub switch. */
export default function AdminEHubDiscoveryWorkspace() {
	const { features, ready } = useEHubFeatures();
	const [tab, setTab] = useState<DiscoveryTab>('categories');
	// A new number remounts the open part, which loads it again.
	const [reloadKey, setReloadKey] = useState(0);
	const isOn = tab === 'categories' ? features.sellerCategoryDiscovery : features.sponsoredDisclosures;

	return (
		<AdminScreen
			title="E-Hub discovery"
			subtitle="Seller categories and sponsored storefronts"
			state={ready ? { kind: 'ready' } : { kind: 'loading', variant: 'list' }}
			onRefresh={() => setReloadKey((current) => current + 1)}
			keyboardAware
			toolbar={(
				<AdminToolbar
					segments={{
						value: tab,
						options: [{ value: 'categories', label: 'Categories' }, { value: 'sponsorships', label: 'Sponsorships' }],
						onChange: (next) => setTab(next === 'sponsorships' ? 'sponsorships' : 'categories'),
					}}
				/>
			)}
		>
			<View style={{ gap: space.lg }}>
				{!isOn ? (
					<AdminState kind="empty" icon="slash" title={tab === 'categories' ? 'Category review is turned off' : 'Sponsorships are turned off'} description="This part of E-Hub is switched off on the server." />
				) : tab === 'categories' ? (
					<EHubSellerCategoryReview key={`categories-${reloadKey}`} />
				) : (
					<EHubSponsorshipManager key={`sponsorships-${reloadKey}`} />
				)}
			</View>
		</AdminScreen>
	);
}
