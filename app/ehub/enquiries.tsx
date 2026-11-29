import { useLocalSearchParams } from 'expo-router';
import EHubEnquiryInboxScreen from '@/components/ehub/EHubEnquiryInboxScreen';
import EHubQuotesInboxScreen from '@/components/ehub/quotes/EHubQuotesInboxScreen';

export default function EHubEnquiriesRoute() {
  const { tab, mode, quote, provider, view } = useLocalSearchParams<{ tab?: string; mode?: string; quote?: string; provider?: string; view?: string }>();
  if (tab !== 'quotes') return <EHubEnquiryInboxScreen />;
  return <EHubQuotesInboxScreen mode={mode === 'sent' ? 'sent' : 'received'}
    quoteId={typeof quote === 'string' ? quote : undefined}
    providerId={typeof provider === 'string' ? provider : undefined}
    view={view === 'requests' || view === 'open' ? view : undefined} />;
}
