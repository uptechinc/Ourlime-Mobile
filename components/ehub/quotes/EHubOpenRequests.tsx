import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import CustomModal from '@/components/ui/CustomModal';
import { EHubNotice } from '@/components/ehub/EHubParts';
import { EHubQuoteButton, EHubQuoteResponseForm, type EHubQuoteStyles } from '@/components/ehub/quotes/EHubQuoteForms';
import { formatQuoteDate, formatQuoteMoney, QUOTE_STATUS_LABELS } from '@/lib/hooks/ehub/useEHubQuotes';
import { useEHubMyOpenRequests, useEHubProviderOpenRequests } from '@/lib/hooks/ehub/useEHubOpenRequests';
import { MAX_DISCOVERABLE_RESPONSES, type EHubOwnOpenQuoteRequest } from '@/lib/types/ehubQuotes';

const INBOX = '/ehub/enquiries';

function requestState(item: EHubOwnOpenQuoteRequest): string {
  if (item.status === 'open' && item.expiresAt <= Date.now()) return 'Expired';
  return QUOTE_STATUS_LABELS[item.status];
}

/** The buyer's requests that eligible providers can find, with offer counts and a close action (same as the website). */
export function EHubMyOpenRequests({ styles }: { styles: EHubQuoteStyles }) {
  const router = useRouter();
  const requests = useEHubMyOpenRequests();
  const [closing, setClosing] = useState<EHubOwnOpenQuoteRequest | null>(null);
  return <>
    <Text accessibilityRole="header" style={styles.heading}>My open requests</Text>
    <Text style={styles.secondary}>Eligible providers in the category and area you chose can see these requests, without your name, contact details or files. Offers arrive in your Sent quotes. Each request takes up to {MAX_DISCOVERABLE_RESPONSES} offers and closes after 14 days.</Text>
    {requests.error ? <EHubNotice tone="error" text={requests.error} actionLabel="Reload" onAction={requests.refresh} /> : null}
    {requests.notice ? <Text accessibilityLiveRegion="polite" style={styles.label}>{requests.notice}</Text> : null}
    {requests.items === null ? <ActivityIndicator accessibilityLabel="Loading your requests" />
      : !requests.items.length ? <View style={styles.card}>
        <Text style={styles.text}>You have no open requests. To post one, open a provider’s profile, choose Request a quote and pick “Let eligible providers find this request”.</Text>
        <EHubQuoteButton label="Find service providers" styles={styles} onPress={() => router.push('/ehub/discover')} />
      </View>
        : requests.items.map((item) => {
          const state = requestState(item);
          return <View key={item.id} style={styles.card}>
            <Text style={styles.label}>{item.category} · {item.area}</Text>
            <Text style={styles.secondary}>{state} · {item.responseCount} of {MAX_DISCOVERABLE_RESPONSES} offers · {state === 'Open' ? 'Closes' : 'Posted'} {formatQuoteDate(state === 'Open' ? item.expiresAt : item.createdAt)}</Text>
            <View style={styles.row}>
              {item.responseCount ? <EHubQuoteButton label="Review offers in Sent quotes" styles={styles} onPress={() => router.replace(`${INBOX}?tab=quotes&mode=sent` as Href)} /> : null}
              {state === 'Open' ? <EHubQuoteButton label="Close request" styles={styles} disabled={requests.busy} accessibilityLabel={`Close request for ${item.category} in ${item.area}`}
                onPress={() => setClosing(item)} /> : null}
            </View>
          </View>;
        })}
    {requests.cursor ? <EHubQuoteButton label="Load more" styles={styles} disabled={requests.busy} onPress={() => void requests.loadMore()} /> : null}
    <CustomModal visible={closing !== null} type="warning" title="Close this request?"
      message={`Providers will no longer find it or send offers.${closing?.responseCount ? ' Offers you have not accepted will close too.' : ''}`}
      confirmText="Close request" cancelText="Keep it open" isLoading={requests.busy}
      onClose={() => setClosing(null)} onConfirm={() => { const target = closing; setClosing(null); if (target) void requests.close(target.id); }} />
  </>;
}

/** Requests eligible for this provider's services and areas, without the buyer's identity (same as the website). */
export function EHubProviderOpenRequests({ styles }: { styles: EHubQuoteStyles }) {
  const router = useRouter();
  const open = useEHubProviderOpenRequests();
  const [responding, setResponding] = useState<string | null>(null);
  if (open.providers === null) return <ActivityIndicator accessibilityLabel="Loading your storefronts" />;
  return <>
    <Text accessibilityRole="header" style={styles.heading}>Open requests</Text>
    <Text style={styles.secondary}>Customers posted these for providers in your services and areas. You see the request but not who sent it. If you send a quote, the customer sees your storefront name and your offer, and their details are shared only through EHub after they accept.</Text>
    {open.error ? <EHubNotice tone="error" text={open.error} actionLabel="Reload" onAction={open.refresh} /> : null}
    {!open.providers.length ? <View style={styles.card}>
      <Text style={styles.text}>Open requests are shown to active service storefronts.</Text>
      <EHubQuoteButton label="Add services in Seller Center" styles={styles} onPress={() => router.push('/ehub/seller')} />
    </View> : <>
      {open.providers.length > 1 ? <View style={styles.field}>
        <Text style={styles.label}>Storefront</Text>
        <View style={styles.row}>{open.providers.map((provider) => <EHubQuoteButton key={provider.providerId} label={provider.providerName} styles={styles}
          selected={provider.providerId === open.providerId} onPress={() => { setResponding(null); open.selectProvider(provider.providerId); }} />)}</View>
      </View> : null}
      <View style={styles.field}>
        <Text style={styles.label}>Service</Text>
        <View style={styles.row}>
          <EHubQuoteButton label="All my services" styles={styles} selected={!open.category} onPress={() => { setResponding(null); open.selectCategory(''); }} />
          {(open.provider?.services ?? []).map((service) => <EHubQuoteButton key={service} label={service} styles={styles} selected={open.category === service}
            onPress={() => { setResponding(null); open.selectCategory(service); }} />)}
        </View>
      </View>
      {open.items === null ? <ActivityIndicator accessibilityLabel="Loading open requests" />
        : !open.items.length ? <View style={styles.card}><Text style={styles.text}>No open requests match your services and areas right now. Check again later.</Text></View>
          : open.items.map((item) => <View key={item.id} style={styles.card}>
            <Text accessibilityRole="header" style={styles.label}>{item.category} · {item.area}</Text>
            <Text style={styles.secondary}>{item.timing} · Closes {formatQuoteDate(item.expiresAt)}</Text>
            {item.budgetMinMinor !== null && item.budgetMaxMinor !== null ? <Text style={styles.text}>Budget {formatQuoteMoney(item.budgetMinMinor)} to {formatQuoteMoney(item.budgetMaxMinor)}</Text> : null}
            <Text style={styles.text}>{item.description}</Text>
            {item.responded ? <>
              <Text accessibilityLiveRegion="polite" style={styles.label}>You already sent a quote.</Text>
              <EHubQuoteButton label="Revise it from Received quotes" styles={styles} onPress={() => router.replace(`${INBOX}?tab=quotes&mode=received` as Href)} />
            </> : responding === item.id ? <>
              <EHubQuoteResponseForm title={`Quote for ${item.category}`} styles={styles} isBusy={open.busy} onSend={(fields) => {
                void open.respond(item.id, fields).then((quoteId) => { if (quoteId) router.push(`${INBOX}?tab=quotes&mode=received&quote=${quoteId}` as Href); });
              }} />
              <EHubQuoteButton label="Cancel" styles={styles} disabled={open.busy} onPress={() => setResponding(null)} />
            </> : <EHubQuoteButton label="Send a quote" styles={styles} primary disabled={open.busy} accessibilityLabel={`Send a quote for ${item.category} in ${item.area}`}
              onPress={() => setResponding(item.id)} />}
          </View>)}
      {open.cursor ? <EHubQuoteButton label="Load more" styles={styles} disabled={open.busy} onPress={() => void open.loadMore()} /> : null}
    </>}
  </>;
}
