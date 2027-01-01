import { useMemo, useState } from 'react';
import { ActivityIndicator, Clipboard, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import PageHeader from '@/components/ui/PageHeader';
import CustomModal from '@/components/ui/CustomModal';
import { createQuoteStyles, EHubQuoteButton, EHubQuoteField, EHubQuoteResponseForm, type EHubQuoteStyles } from '@/components/ehub/quotes/EHubQuoteForms';
import { EHubMyOpenRequests, EHubProviderOpenRequests } from '@/components/ehub/quotes/EHubOpenRequests';
import { useEHubDiscoverableRequest } from '@/lib/hooks/ehub/useEHubOpenRequests';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import { NeedsAttention } from '@/components/ui/NeedsAttention';
import { EHubQuoteComparison } from '@/components/ehub/quotes/EHubQuoteComparison';
import EHubQuoteAppointment from '@/components/ehub/quotes/EHubQuoteAppointment';
import { EHubQuoteFilePicker, EHubQuoteFiles } from '@/components/ehub/quotes/EHubQuoteFiles';
import { useEHubQuoteRecipients } from '@/lib/hooks/ehub/useEHubQuoteRecipients';
import EHubSectionNav from '@/components/ehub/EHubSectionNav';
import { EHubNotice, useEHubLayout } from '@/components/ehub/EHubParts';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { formatQuoteDate, formatQuoteMoney, QUOTE_REQUEST_FIELDS, QUOTE_STATUS_LABELS, useEHubQuotes, type EHubQuoteCommand } from '@/lib/hooks/ehub/useEHubQuotes';
import { DISCOVERABLE_REQUEST_DAYS, MAX_DISCOVERABLE_RESPONSES, MAX_QUOTE_PROVIDERS } from '@/lib/types/ehubQuotes';
import type { EHubQuoteAudience, EHubQuoteComparison as QuoteComparison, EHubQuoteFileInput, EHubQuoteMode, EHubQuoteProvider, EHubQuoteRequestFields, EHubQuoteRevision } from '@/lib/types/ehubQuotes';

/** `view` opens the buyer's "My open requests" or the provider's "Open requests" (discoverableQuotes flag). */
export type EHubQuotesView = 'requests' | 'open';
type EHubQuotesInboxScreenProps = { mode: EHubQuoteMode; quoteId?: string; providerId?: string; view?: EHubQuotesView };
type EHubQuoteFormProps = { styles: EHubQuoteStyles; isBusy: boolean; onSubmit: (command: EHubQuoteCommand) => Promise<void> };
type EHubQuoteRequestFormProps = EHubQuoteFormProps & EHubQuoteProvider & { allowDiscoverable: boolean };

const INBOX = '/ehub/enquiries';

/** Who can see a request: the plain-language explanation shown before the buyer confirms. */
function describeDiscoverableAudience(category: string, area: string): string {
  return `Eligible service providers who offer ${category || 'this service'} and serve ${area.trim() || 'the area you enter'} can find this request. They see the category, area, timing, description and budget, but not your name, contact details or files until you accept a quote. Up to ${MAX_DISCOVERABLE_RESPONSES} providers can send offers, and the request closes after ${DISCOVERABLE_REQUEST_DAYS} days.`;
}

function EHubQuoteRequestForm({ providerId, providerName, services, styles, isBusy, onSubmit, allowDiscoverable }: EHubQuoteRequestFormProps) {
  const router = useRouter();
  const [audience, setAudience] = useState<EHubQuoteAudience>('directed');
  const discoverable = allowDiscoverable && audience === 'discoverable';
  const openRequest = useEHubDiscoverableRequest();
  const [fields, setFields] = useState<Omit<EHubQuoteRequestFields, 'providerId' | 'recipientConfirmed'>>({
    category: services[0] ?? '', area: '', timing: '', description: '', budgetMin: '', budgetMax: '',
  });
  const [confirmed, setConfirmed] = useState(false);
  const [attachments, setAttachments] = useState<EHubQuoteFileInput[]>([]);
  const [readingFile, setReadingFile] = useState(false);
  const [search, setSearch] = useState('');
  const { profile } = usePageAccess();
  const recipients = useEHubQuoteRecipients(providerId, profile?.uid);
  const recipientNames = [providerName, ...recipients.selected.map((provider) => provider.name)].join(', ');
  const busy = isBusy || openRequest.busy;
  const handleSend = () => {
    if (discoverable) {
      void openRequest.send(fields).then((requestId) => { if (requestId) router.replace(`${INBOX}?tab=quotes&mode=sent&view=requests` as Href); });
      return;
    }
    const input = { recipientConfirmed: true as const, ...fields, ...(attachments.length ? { attachments } : {}) };
    const providerIds = [providerId, ...recipients.selected.map((provider) => provider.id)];
    void onSubmit(providerIds.length > 1 ? { action: 'create_group', providerIds, ...input } : { action: 'create', providerId, ...input });
  };
  const canSubmit = confirmed && fields.area.trim() && fields.timing.trim() && fields.description.trim();
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>{discoverable ? 'Request quotes from eligible providers' : `Request a quote from ${providerName}`}</Text>
    {allowDiscoverable ? <View style={styles.field} accessibilityRole="radiogroup" accessibilityLabel="Who should receive this request?">
      <Text style={styles.label}>Who should receive this request?</Text>
      {([['directed', `Send to ${providerName}`, 'Only the providers you confirm receive it. You can add up to two more and attach files.'],
        ['discoverable', 'Let eligible providers find this request', 'Providers in this category and area can find it and send an offer. No attachments.']] as const).map(([value, label, hint]) =>
        <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: audience === value, disabled: busy }} accessibilityLabel={`${label}. ${hint}`} disabled={busy}
          onPress={() => { setAudience(value); setConfirmed(false); }} style={[styles.button, audience === value && styles.selected]}>
          <Text style={styles.buttonText}>{audience === value ? '◉' : '○'} {label}</Text>
          <Text style={styles.secondary}>{hint}</Text>
        </Pressable>)}
    </View> : null}
    <Text style={styles.secondary}>{discoverable
      ? 'Enter an approximate area. Phone numbers, email addresses and links are not allowed, because providers you have not chosen will read this request.'
      : 'Your request is shared with the providers you confirm below. Enter an approximate area and keep contact details and exact addresses out of the description.'}</Text>
    <Text accessibilityRole="header" style={styles.label}>Service category</Text>
    <View style={styles.row}>{services.map((service) =>
      <EHubQuoteButton key={service} label={service} styles={styles} selected={fields.category === service} disabled={busy} onPress={() => {
        if (service !== fields.category) {
          setFields({ ...fields, category: service });
          recipients.reset();
          setConfirmed(false);
        }
      }} />)}</View>
    {!discoverable ? <View style={styles.card}>
      <Text style={styles.label}>Find other providers (optional)</Text>
      <TextInput accessibilityLabel="Find other providers" value={search} maxLength={120} onChangeText={setSearch} editable={!isBusy}
        returnKeyType="search" onSubmitEditing={() => { if (!recipients.busy && !isBusy) void recipients.search(search, fields.category); }} style={styles.input} />
      <EHubQuoteButton label={recipients.busy ? 'Searching…' : 'Find providers'} styles={styles} disabled={recipients.busy || isBusy}
        onPress={() => void recipients.search(search, fields.category)} />
      {recipients.error ? <EHubNotice tone="error" text={recipients.error} /> : null}
      {recipients.results?.length === 0 ? <Text style={styles.secondary}>No matching providers found.</Text> : null}
      {[...recipients.selected, ...(recipients.results ?? []).filter((provider) => !recipients.selected.some((item) => item.id === provider.id))].map((provider) => {
        const checked = recipients.selected.some((item) => item.id === provider.id);
        const disabled = isBusy || (!checked && recipients.selected.length >= MAX_QUOTE_PROVIDERS - 1);
        return <Pressable key={provider.id} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={provider.name} disabled={disabled}
          onPress={() => { recipients.toggle(provider); setConfirmed(false); }} style={[styles.button, disabled && styles.disabled]}>
          <Text style={styles.buttonText}>{checked ? '☑' : '☐'} {provider.name}{provider.location ? ` · ${provider.location}` : ''}</Text>
        </Pressable>;
      })}
    </View> : null}
    {QUOTE_REQUEST_FIELDS.map((field) => <EHubQuoteField key={field.name} {...field} value={fields[field.name] ?? ''} styles={styles}
      multiline={field.name === 'description'} money={field.name === 'budgetMin' || field.name === 'budgetMax'}
      onChange={(value) => setFields({ ...fields, [field.name]: value })} />)}
    {discoverable
      ? <Text style={styles.secondary}>Attachments are not available for requests that providers can find, because files can show private details such as your address or face. Describe the work instead; you can share files with the provider you accept.</Text>
      : <EHubQuoteFilePicker files={attachments} disabled={busy || readingFile} onReading={setReadingFile} onChange={(files) => {
        setAttachments(files);
        setConfirmed(false);
      }} />}
    {discoverable ? <View style={[styles.card, styles.selected]}><Text style={styles.text}>{describeDiscoverableAudience(fields.category, fields.area)}</Text></View> : null}
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: confirmed }} style={styles.button} onPress={() => setConfirmed(!confirmed)}
      accessibilityLabel={discoverable ? 'I understand who can see this request.' : `Send this request to ${recipientNames}.`}
      accessibilityHint={discoverable ? describeDiscoverableAudience(fields.category, fields.area) : undefined}>
      <Text style={styles.buttonText}>{confirmed ? '☑' : '☐'} {discoverable ? 'I understand who can see this request.' : `Send this request to ${recipientNames}.`}</Text>
    </Pressable>
    {openRequest.error ? <EHubNotice tone="error" text={openRequest.error} /> : null}
    <EHubQuoteButton label={busy ? 'Sending…' : discoverable ? 'Post request' : 'Send quote request'} styles={styles} primary disabled={busy || readingFile || !canSubmit}
      onPress={handleSend} />
  </View>;
}

function EHubQuoteRevisionCard({ revision, accepted, styles }: { revision: EHubQuoteRevision; accepted: boolean; styles: EHubQuoteStyles }) {
  const fields = [
    { name: 'Scope', text: revision.scope }, { name: 'Schedule', text: revision.schedule }, { name: 'Inclusions', text: revision.inclusions },
    { name: 'Exclusions', text: revision.exclusions }, { name: 'Terms', text: revision.terms },
  ];
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>Revision {revision.revision}{accepted ? ' · Accepted' : ''}</Text>
    <Text style={styles.text}>{revision.pricing === 'fixed' ? 'Fixed price' : 'Estimate'} · {formatQuoteMoney(revision.amountMinor)}</Text>
    <Text style={styles.secondary}>Sent {formatQuoteDate(revision.createdAt)} · Expires {formatQuoteDate(revision.expiresAt)}</Text>
    {fields.filter((field) => field.text).map((field) => <View key={field.name} style={styles.field}>
      <Text style={styles.label}>{field.name}</Text><Text style={styles.text}>{field.text}</Text>
    </View>)}
  </View>;
}

function EHubQuotesContent({ mode, quoteId, providerId, view, styles }: EHubQuotesInboxScreenProps & { styles: EHubQuoteStyles }) {
  const router = useRouter();
  const { features } = useEHubFeatures();
  const openView = features.discoverableQuotes ? view : undefined;
  const quotes = useEHubQuotes({ mode, quoteId, providerId });
  const [confirmation, setConfirmation] = useState<'accept' | 'close' | 'project' | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [referenceMessage, setReferenceMessage] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [comparison, setComparison] = useState<QuoteComparison | null>(null);
  const detail = quotes.view?.kind === 'detail' ? quotes.view.data : null;
  const latest = detail?.revisions[0];
  const quoteList = `${INBOX}?tab=quotes&mode=${mode}`;

  const handleSelect = (id: string) => setSelected((current) => current.includes(id)
    ? current.filter((selectedId) => selectedId !== id) : current.length < 3 ? [...current, id] : current);

  const handleCompare = async () => {
    const result = await quotes.compare(selected);
    if (result) setComparison(result);
  };

  const handleReload = () => {
    setSelected([]);
    setComparison(null);
    quotes.refresh();
  };

  const handleSubmit = async (command: EHubQuoteCommand) => {
    const id = await quotes.mutate(command);
    if (!id) return;
    if (command.action === 'create' || command.action === 'create_group') router.replace(`${INBOX}?tab=quotes&mode=sent&quote=${id}` as Href);
    else { setIsEditing(false); quotes.refresh(); }
  };

  const handleCreateProject = async (quoteId: string, revision: number) => {
    const projectId = await quotes.createProject(quoteId, revision);
    if (projectId) { quotes.refresh(); router.push({ pathname: '/projectManagement/[id]', params: { id: projectId } }); }
  };

  const handleConfirm = () => {
    if (!detail || !confirmation) return;
    if (confirmation === 'project') {
      setConfirmation(null);
      if (detail.acceptedRevision !== null) void handleCreateProject(detail.id, detail.acceptedRevision);
      return;
    }
    const command: EHubQuoteCommand | null = confirmation === 'close'
      ? { action: 'close', quoteId: detail.id }
      : latest ? { action: 'accept', quoteId: detail.id, expectedRevision: latest.revision } : null;
    setConfirmation(null);
    if (command) void handleSubmit(command);
  };

  return <>
    {(quoteId || providerId) ? <EHubQuoteButton label="Back to quotes" styles={styles} onPress={() => router.replace(quoteList as Href)} /> : null}
    {quotes.error ? <EHubNotice tone="error" text={quotes.error} actionLabel="Reload" onAction={handleReload} /> : null}
    {comparison ? <EHubQuoteComparison comparison={comparison} inbox={quoteList} onBack={() => setComparison(null)} />
      : quotes.isLoading ? <ActivityIndicator accessibilityLabel="Loading quotes" /> : quotes.view?.kind === 'provider'
      ? <EHubQuoteRequestForm {...quotes.view.data} allowDiscoverable={features.discoverableQuotes} styles={styles} isBusy={quotes.isBusy} onSubmit={handleSubmit} />
      : quotes.view?.kind === 'inbox' ? <>
        <View style={styles.row} accessibilityRole="tablist">
          <EHubQuoteButton label="Received" styles={styles} selected={!openView && mode === 'received'} onPress={() => router.setParams({ mode: 'received', view: '' })} />
          <EHubQuoteButton label="Sent" styles={styles} selected={!openView && mode === 'sent'} onPress={() => router.setParams({ mode: 'sent', view: '' })} />
          {features.discoverableQuotes ? <>
            <EHubQuoteButton label="Open requests" styles={styles} selected={openView === 'open'} onPress={() => router.setParams({ mode: 'received', view: 'open' })} />
            <EHubQuoteButton label="My open requests" styles={styles} selected={openView === 'requests'} onPress={() => router.setParams({ mode: 'sent', view: 'requests' })} />
          </> : null}
        </View>
        {openView === 'requests' ? <EHubMyOpenRequests styles={styles} /> : openView === 'open' ? <EHubProviderOpenRequests styles={styles} /> : <>
        <NeedsAttention items={quotes.view.data.items.filter((item) => item.attention || item.appointmentPending).map((item) => ({
          id: item.id, title: `${item.category} · ${item.providerName}`,
          detail: item.appointmentPending ? 'Review the proposed appointment' : item.attention === 'reply' ? 'Send a quote' : 'Review the latest quote', href: `${quoteList}&quote=${item.id}` as Href,
        }))} />
        {mode === 'sent' && quotes.view.data.items.some((item) => item.attention === 'review') ? <>
          <EHubQuoteButton label={`Compare selected (${selected.length})`} styles={styles} disabled={selected.length < 2 || quotes.isBusy} onPress={() => void handleCompare()} />
          <Text style={styles.secondary}>Select two or three current offers.</Text>
        </> : null}
        {quotes.view.data.items.map((item) => {
          const isSelected = selected.includes(item.id);
          const disabled = quotes.isBusy || (selected.length === 3 && !isSelected);
          return <View key={item.id} style={styles.card}>
            <Pressable accessibilityRole="link" onPress={() => router.push(`${quoteList}&quote=${item.id}` as Href)}>
              <Text style={styles.label}>{item.category} · {item.providerName}</Text>
              <Text style={styles.secondary}>{QUOTE_STATUS_LABELS[item.status]} · {formatQuoteDate(item.updatedAt)}</Text>
            </Pressable>
            {mode === 'sent' && item.attention === 'review' ? <Pressable accessibilityRole="checkbox" disabled={disabled}
              accessibilityState={{ checked: isSelected, disabled }} accessibilityLabel={`Compare ${item.category} from ${item.providerName}`}
              onPress={() => handleSelect(item.id)} style={[styles.button, disabled && styles.disabled]}>
              <Text style={styles.buttonText}>{isSelected ? '☑' : '☐'} Add to comparison</Text>
            </Pressable> : null}
          </View>;
        })}
        {!quotes.view.data.items.length ? <View style={styles.card}>
          <Text style={styles.text}>No quotes to show.</Text><EHubQuoteButton label="Find service providers" styles={styles} onPress={() => router.push('/ehub/discover')} />
        </View> : null}
        {quotes.view.data.cursor ? <EHubQuoteButton label="Load more" styles={styles} disabled={quotes.isBusy} onPress={() => void quotes.loadMore()} /> : null}
        </>}
      </> : detail ? <>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>{detail.category} · {detail.providerName}</Text>
          <Text style={styles.label}>{QUOTE_STATUS_LABELS[detail.status]}{detail.acceptedAt !== null ? ` · ${formatQuoteDate(detail.acceptedAt)}` : ''}</Text>
          <Text style={styles.text}>{detail.area} · {detail.timing}</Text>
          {detail.budgetMinMinor !== null && detail.budgetMaxMinor !== null
            ? <Text style={styles.text}>Budget {formatQuoteMoney(detail.budgetMinMinor)} to {formatQuoteMoney(detail.budgetMaxMinor)}</Text> : null}
          <Text style={styles.secondary}>{detail.description}</Text>
          {detail.attachments?.length ? <EHubQuoteFiles key={detail.id} quoteId={detail.id} files={detail.attachments} /> : null}
          <EHubQuoteButton label="Copy quote reference" styles={styles} onPress={() => {
            try {
              Clipboard.setString(detail.id);
              setReferenceMessage('Quote reference copied.');
            } catch {
              setReferenceMessage('Could not copy the quote reference.');
            }
          }} />
          {referenceMessage ? <Text accessibilityLiveRegion="polite" style={styles.secondary}>{referenceMessage}</Text> : null}
        </View>
        {detail.status === 'accepted' ? <EHubQuoteAppointment key={detail.id} quote={detail} isBusy={quotes.isBusy} onSubmit={handleSubmit} onChanged={quotes.refresh} /> : null}
        {detail.status === 'accepted' && detail.role === 'buyer' ? <View style={styles.card}>
          {detail.projectLink?.id
            ? <EHubQuoteButton label="Open linked project" styles={styles} onPress={() => {
              if (detail.projectLink?.id) router.push({ pathname: '/projectManagement/[id]', params: { id: detail.projectLink.id } });
            }} />
            : detail.projectLink ? <Text style={styles.secondary}>The linked project is unavailable.</Text>
              : <EHubQuoteButton label="Create a private project" styles={styles} disabled={quotes.isBusy} onPress={() => setConfirmation('project')} />}
        </View> : null}
        {detail.relatedOffers?.length ? <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.heading}>Other offers for this request</Text>
          {detail.relatedOffers.map((offer) => <Pressable key={offer.id} accessibilityRole="link"
            onPress={() => router.push(`${quoteList}&quote=${offer.id}` as Href)} style={styles.button}>
            <Text style={styles.buttonText}>{offer.providerName}</Text>
            <Text style={styles.secondary}>{QUOTE_STATUS_LABELS[offer.status]}</Text>
          </Pressable>)}
        </View> : null}
        <Text accessibilityRole="header" style={styles.heading}>Quote history</Text>
        {detail.revisions.length ? detail.revisions.map((revision) =>
          <EHubQuoteRevisionCard key={revision.revision} revision={revision} styles={styles} accepted={revision.revision === detail.acceptedRevision} />)
          : <Text style={styles.secondary}>The provider has yet to send a quote.</Text>}
        {detail.status === 'open' && detail.role === 'provider' && (isEditing
          ? <EHubQuoteResponseForm latest={latest} styles={styles} isBusy={quotes.isBusy}
            onSend={(fields) => void handleSubmit({ ...fields, action: 'respond', quoteId: detail.id, expectedRevision: latest?.revision ?? 0 })} />
          : <EHubQuoteButton label={latest ? 'Revise quote' : 'Respond with a quote'} styles={styles} primary disabled={quotes.isBusy} onPress={() => setIsEditing(true)} />)}
        {detail.status === 'open' && detail.role === 'buyer' ? <View style={styles.row}>
          {latest && latest.expiresAt > Date.now()
            ? <EHubQuoteButton label={`Accept revision ${latest.revision}`} styles={styles} primary disabled={quotes.isBusy} onPress={() => setConfirmation('accept')} />
            : latest ? <Text style={styles.secondary}>The latest quote has expired.</Text> : null}
          <EHubQuoteButton label="Close request" styles={styles} disabled={quotes.isBusy} onPress={() => setConfirmation('close')} />
        </View> : null}
      </> : null}
    <CustomModal visible={confirmation !== null} type={confirmation === 'close' ? 'warning' : 'info'}
      title={confirmation === 'project' ? 'Create a private project?' : confirmation === 'accept' ? 'Accept this quote?' : 'Close this request?'}
      message={confirmation === 'project' ? 'You will own this private eProject. You can invite collaborators from the project when you are ready.' : confirmation === 'accept' ? `Accept revision ${latest?.revision}. EHub will record your agreement. You can then suggest an appointment time here and arrange payment directly with the provider.${detail?.relatedOffers ? ' Other offers in this request will close.' : ''}` : detail?.relatedOffers ? 'This closes the request for every provider you selected.' : 'The provider will no longer be able to send or revise a quote for this request.'}
      confirmText={confirmation === 'project' ? 'Create project' : confirmation === 'accept' ? 'Accept quote' : 'Close request'} cancelText="Cancel" onClose={() => setConfirmation(null)} onConfirm={handleConfirm} />
  </>;
}

export default function EHubQuotesInboxScreen(props: EHubQuotesInboxScreenProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { profile, loading } = usePageAccess();
  const layout = useEHubLayout();
  const styles = useMemo(() => createQuoteStyles(colors), [colors]);
  return <SafeAreaView /* discipline-exempt safe-area-edges: the page header applies the top inset */ edges={['left', 'right']} style={styles.screen}>
    <PageHeader title="My quotes" onBackPress={() => router.back()} />
    <EHubSectionNav currentLabel="My enquiries" />
    <KeyboardSafeView style={styles.screen}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <View style={[styles.body, { width: layout.contentWidth, paddingHorizontal: layout.gutter }]}>
          <EHubQuoteButton label="My enquiries" styles={styles} onPress={() => router.replace(`${INBOX}?mode=${props.mode}` as Href)} />
          {loading ? <ActivityIndicator accessibilityLabel="Loading your account" /> : profile
            ? <EHubQuotesContent key={[profile.uid, props.mode, props.providerId, props.quoteId, props.view].join(':')} {...props} styles={styles} />
            : <View style={styles.card}><Text style={styles.text}>Sign in to manage quotes.</Text>
              <EHubQuoteButton label="Sign in" styles={styles} primary onPress={() => router.push({
                pathname: '/(auth)/login',
                params: { next: `${INBOX}?tab=quotes&mode=${props.mode}${props.providerId ? `&provider=${encodeURIComponent(props.providerId)}` : ''}${props.quoteId ? `&quote=${encodeURIComponent(props.quoteId)}` : ''}` },
              })} /></View>}
        </View>
        <CopyrightFooter />
      </ScrollView>
    </KeyboardSafeView>
  </SafeAreaView>;
}
