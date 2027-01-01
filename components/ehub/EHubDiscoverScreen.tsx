import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Building2, Search } from 'lucide-react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import PageHeader from '@/components/ui/PageHeader';
import DateTimeField from '@/components/ui/DateTimeField';
import FilterSheet, { readSingleFilter } from '@/components/ui/FilterSheet';
import { EHUB_ADVERTISED_START_TIMES, getEHubAppointmentDateRange } from '@/lib/utils/ehubAppointmentDiscovery';
import { EHUB_RATING_OPTIONS } from '@/lib/utils/ehubRatingOptions';
import { localCalendarDay } from '@/lib/utils/eHubAppointmentDisplay';
import EHubSectionNav from '@/components/ehub/EHubSectionNav';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubProviderDirectory } from '@/lib/hooks/useEHub';
import { EHubChip, EHubEmptyState, EHubLinkButton, EHubNotice, EHubProviderCard, useEHubLayout } from '@/components/ehub/EHubParts';
import { EHubDiscoverResultsSkeleton } from '@/components/ehub/EHubSkeletons';
import type { EHubProvider, EHubProviderKind } from '@/lib/types/ehubDiscovery';
import { EHUB_WEEKDAYS } from '@/lib/types/ehubQuotes';
import EHubSponsoredLabel from '@/components/ehub/EHubSponsoredLabel';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { eHubService } from '@/lib/services/EHubService';
import { EHUB_SERVICE_TAXONOMY } from '@/lib/utils/ehubServiceTaxonomy';
import { EHUB_SERVICE_AREAS } from '@/lib/utils/ehubServiceAreas';

type KindFilter = 'all' | EHubProviderKind;

// Same areas as the website's /ehub/discover.
const TRINIDAD_AND_TOBAGO_AREAS = ['All locations', 'Nationwide', 'Port of Spain', 'San Fernando', 'Chaguanas', 'Arima', 'Point Fortin', 'Couva', 'Sangre Grande', 'Tobago'];
// Service types and areas (EHUB_PROVIDER_PROJECTIONS): the same IDs and keys as the website's pickers.
const SERVICE_TYPE_OPTIONS = [{ value: '', label: 'All service types' }, ...EHUB_SERVICE_TAXONOMY.map((option) => ({ value: option.id, label: option.parent ? option.label : `All ${option.label.toLowerCase()}` }))];
const AREA_OPTIONS = [{ value: '', label: 'All areas' }, ...EHUB_SERVICE_AREAS.map((option) => ({ value: option.key, label: option.label }))];
const TIME_OPTIONS = [{ value: '', label: 'Any start time' }, ...EHUB_ADVERTISED_START_TIMES.map((time) => ({ value: time, label: time }))];
const KIND_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'Businesses & professionals' },
  { value: 'business', label: 'Businesses' },
  { value: 'professional', label: 'Professionals' },
];

/** The website's /ehub/discover: active businesses and professionals filtered by search, category, location and type. */
export default function EHubDiscoverScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; search?: string }>();
  const { colors } = useAppTheme();
  const layout = useEHubLayout();
  const styles = useMemo(() => createStyles(colors, layout.gutter), [colors, layout.gutter]);
  const [search, setSearch] = useState(params.search ?? '');
  const [category, setCategory] = useState('All categories');
  const [location, setLocation] = useState('All locations');
  const [ratingLabel, setRatingLabel] = useState<string>(EHUB_RATING_OPTIONS[0].label);
  const ratingValue = EHUB_RATING_OPTIONS.find(({ label }) => label === ratingLabel)?.value;
  const [appointmentDay, setAppointmentDay] = useState('Any day');
  const [appointmentDate, setAppointmentDate] = useState<Date | null>(null);
  const [appointmentTime, setAppointmentTime] = useState('');
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const dateRange = getEHubAppointmentDateRange();
  const weekday = EHUB_WEEKDAYS.findIndex((day) => day === appointmentDay);
  const [kind, setKind] = useState<KindFilter>(params.kind === 'business' || params.kind === 'professional' ? params.kind : 'all');
  const { features } = useEHubFeatures();
  const usesProjections = features.providerProjections;
  const [serviceCategory, setServiceCategory] = useState('');
  const [area, setArea] = useState('');
  const [servicePickerOpen, setServicePickerOpen] = useState(false);
  // Approved seller-entered names (EHUB_SELLER_CATEGORY_DISCOVERY), offered before a matching storefront loads.
  const [approvedCategories, setApprovedCategories] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    if (!features.sellerCategoryDiscovery) { setApprovedCategories([]); return; }
    void eHubService.getApprovedSellerCategories('discover').then((labels) => { if (active) setApprovedCategories(labels); });
    return () => { active = false; };
  }, [features.sellerCategoryDiscovery]);
  // The Professionals pill sets ?kind= on this screen when it is already open.
  useEffect(() => {
    if (params.kind === 'business' || params.kind === 'professional' || params.kind === 'all') setKind(params.kind);
  }, [params.kind]);
  // The Type filter writes ?kind= too, so the section bar lights Professionals or Storefronts to match.
  const handleKindSelect = (label: string) => {
    const nextKind = KIND_OPTIONS.find((option) => option.label === label)?.value ?? 'all';
    setKind(nextKind);
    router.setParams({ kind: nextKind });
  };
  const providers = useEHubProviderDirectory({
    search,
    category: category === 'All categories' ? undefined : category,
    location: usesProjections || location === 'All locations' ? undefined : location,
    serviceCategory: usesProjections && serviceCategory ? serviceCategory : undefined,
    area: usesProjections && area ? area : undefined,
    kind: kind === 'all' ? undefined : kind,
    minimumRating: ratingValue ? Number(ratingValue) : undefined,
    weekday: weekday >= 0 ? weekday : undefined,
    appointmentDate: appointmentDate ? localCalendarDay(appointmentDate) : undefined,
    appointmentTime: appointmentDate && appointmentTime ? appointmentTime : undefined,
  });
  const providerList = useMemo(() => providers.data ?? [], [providers.data]);
  const categories = useMemo(() => ['All categories', ...[...new Set([...providerList.flatMap((provider) => [...provider.categories, ...provider.services]), ...approvedCategories, ...(category === 'All categories' ? [] : [category])])].sort()], [approvedCategories, category, providerList]);
  const sponsored = features.sponsoredDisclosures ? providers.sponsored.filter((provider) => provider.sponsorship) : [];
  const serviceTypeLabel = SERVICE_TYPE_OPTIONS.find((option) => option.value === serviceCategory)?.label ?? 'All service types';

  // Like the website: when the chosen category is one of the provider's services, the card opens its enquiry form about it.
  const findSelectedService = (provider: EHubProvider) => provider.services.find((service) => service.toLowerCase() === category.toLowerCase());
  const handleOpenProvider = (provider: EHubProvider) => {
    const selectedService = findSelectedService(provider);
    router.push(`/ehub/providers/${encodeURIComponent(provider.id)}${selectedService ? `?service=${encodeURIComponent(selectedService)}` : ''}` as Href);
  };

  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the page header applies the top inset */ edges={['left', 'right']} style={styles.screen}>
      <PageHeader title="Discover" onBackPress={() => router.back()} />
      <EHubSectionNav currentLabel="Discover" />
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={providers.isRefreshing} onRefresh={() => void providers.refresh()} tintColor={colors.accent} />} contentContainerStyle={styles.scrollContent}>
        <View style={styles.hero}>
          <View style={{ width: layout.contentWidth, paddingHorizontal: layout.gutter + 4 }}>
            <Text style={styles.heroEyebrow}>E-Hub discovery</Text>
            <Text style={[styles.heroTitle, layout.isTablet && styles.heroTitleWide]}>Find local businesses and professionals</Text>
            <Text style={styles.heroBody}>Explore active Ourlime business and professional profiles across Trinidad and Tobago. Request a quote and arrange an appointment after you accept an offer.</Text>
          </View>
        </View>

        <View style={[styles.body, { width: layout.contentWidth }]}>
          <View style={styles.filters}>
            <View style={styles.searchBox}>
              <Search size={18} color={colors.mutedText} />
              <TextInput value={search} maxLength={120} onChangeText={setSearch} placeholder="Search services or names" placeholderTextColor={colors.mutedText} returnKeyType="search" accessibilityLabel="Search providers" style={styles.searchInput} />
            </View>
            <FilterRow label="Type" values={KIND_OPTIONS.map((option) => option.label)} selected={KIND_OPTIONS.find((option) => option.value === kind)?.label ?? ''} onSelect={handleKindSelect} styles={styles} />
            <FilterRow label="Category" values={categories} selected={category} onSelect={setCategory} styles={styles} />
            {usesProjections ? <>
              <View style={styles.filterRow}>
                <Text style={styles.filterLabel}>Service type</Text>
                <View style={{ alignItems: 'flex-start' }}><EHubChip label={serviceTypeLabel} selected={Boolean(serviceCategory)} onPress={() => setServicePickerOpen(true)} /></View>
              </View>
              <FilterRow label="Service area" values={AREA_OPTIONS.map((option) => option.label)} selected={AREA_OPTIONS.find((option) => option.value === area)?.label ?? 'All areas'}
                onSelect={(label) => setArea(AREA_OPTIONS.find((option) => option.label === label)?.value ?? '')} styles={styles} />
              {area ? <Text style={{ color: colors.secondaryText, fontSize: 13 }}>Matches providers who list this area or serve nationwide. Distance is not measured; confirm the area with the provider.</Text> : null}
            </> : <FilterRow label="Location" values={TRINIDAD_AND_TOBAGO_AREAS} selected={location} onSelect={setLocation} styles={styles} />}
            <FilterRow label="Minimum service rating" values={EHUB_RATING_OPTIONS.map(({ label }) => label)} selected={ratingLabel} onSelect={setRatingLabel} styles={styles} />
            {ratingValue ? <Text style={{ color: colors.secondaryText, fontSize: 13 }}>Only ratings from published service reviews count.</Text> : null}
            <FilterRow label="Typical appointment day" values={['Any day', ...EHUB_WEEKDAYS]} selected={appointmentDay} onSelect={(day) => { setAppointmentDay(day); if (day !== 'Any day') { setAppointmentDate(null); setAppointmentTime(''); } }} styles={styles} />
            <DateTimeField label="Appointment date" mode="date" value={appointmentDate} placeholder="Choose a date"
              minimumDate={new Date(`${dateRange.min}T00:00:00`)} maximumDate={new Date(`${dateRange.max}T23:59:59`)}
              onChange={(value) => { setAppointmentDate(value); setAppointmentDay('Any day'); }} onClear={() => { setAppointmentDate(null); setAppointmentTime(''); }} />
            {appointmentDate ? <>
              <View style={{ alignItems: 'flex-start' }}>
                <EHubChip label={appointmentTime ? `Advertised start time · ${appointmentTime}` : 'Choose advertised start time'}
                  selected={Boolean(appointmentTime)} onPress={() => setTimePickerOpen(true)} />
              </View>
              <Text style={{ color: colors.secondaryText, fontSize: 13 }}>Times use Trinidad and Tobago’s local clock. A start time matches a 30-minute window in the provider’s advertised hours. Ask the provider to confirm availability.</Text>
            </> : null}
            {weekday >= 0 ? <Text style={{ color: colors.secondaryText, fontSize: 13 }}>Matches providers who publish typical hours. Confirm a specific date with the provider.</Text> : null}
          </View>

          {!providers.isLoading && !providers.error && sponsored.length ? <View accessibilityRole="summary" accessibilityLabel="Sponsored storefronts" style={styles.sponsoredRow}>
            <Text accessibilityRole="header" style={styles.sponsoredTitle}>Sponsored</Text>
            <Text style={styles.sponsoredNote}>Shown separately. Sponsorship does not change the order or filtering of the results below.</Text>
            <View style={[styles.grid, { gap: layout.gap }]}>{sponsored.map((provider) => provider.sponsorship ? <View key={provider.id} style={{ width: layout.providerWidth, gap: 8 }}>
              <EHubSponsoredLabel sponsorship={provider.sponsorship} />
              <EHubProviderCard provider={provider} width={layout.providerWidth} onOpen={() => handleOpenProvider(provider)} actionLabel="View profile & enquire" showRating />
            </View> : null)}</View>
          </View> : null}
          {providers.error ? <EHubNotice tone="error" text={providers.error} actionLabel="Try again" onAction={() => void providers.refresh()} /> : null}
          {providers.isLoading ? <EHubDiscoverResultsSkeleton />
            : !providers.error && providerList.length ? <>
              <Text style={styles.count} accessibilityLiveRegion="polite">{providerList.length} {providerList.length === 1 ? 'provider' : 'providers'} shown</Text>
              <View style={[styles.grid, { gap: layout.gap }]}>{providerList.map((provider) => <EHubProviderCard key={provider.id} provider={provider} width={layout.providerWidth} onOpen={() => handleOpenProvider(provider)} actionLabel={findSelectedService(provider) ? `Enquire about ${category}` : 'View profile & enquire'} showRating />)}</View>
            </>
              : !providers.error && (providers.hasMore || providers.limited) ? <Text style={styles.count} accessibilityLiveRegion="polite">No matching providers in this part of the directory.</Text>
                : !providers.error ? <EHubEmptyState icon={<Building2 size={42} color={colors.mutedText} />} title="No matching providers yet" body="Try changing your filters. Only active business profiles appear here." /> : null}
          {!providers.isLoading && !providers.error && providers.limited ? <Text style={styles.count}>Additional storefronts could not be loaded from this part of the directory.</Text> : null}
          {!providers.isLoading && !providers.error && providers.pageError ? <EHubNotice tone="error" text={providers.pageError} actionLabel="Try again" onAction={() => void providers.loadMore()} /> : null}
          {!providers.isLoading && !providers.error && providers.hasMore ? (
            providers.isLoadingMore ? <ActivityIndicator accessibilityLabel="Loading providers" size="small" color={colors.accent} />
              : <EHubLinkButton label="Load more providers" onPress={() => void providers.loadMore()} />
          ) : null}
        </View>
        <CopyrightFooter />
      </ScrollView>
      {appointmentDate && timePickerOpen ? <FilterSheet visible title="Advertised start time"
        groups={[{ key: 'time', label: 'Trinidad and Tobago time', options: TIME_OPTIONS, value: appointmentTime, defaultValue: '' }]}
        onApply={(values) => setAppointmentTime(readSingleFilter(values, 'time') ?? '')} onClose={() => setTimePickerOpen(false)} /> : null}
      {usesProjections && servicePickerOpen ? <FilterSheet visible title="Service type"
        groups={[{ key: 'service', label: 'Service type', options: SERVICE_TYPE_OPTIONS, value: serviceCategory, defaultValue: '' }]}
        onApply={(values) => setServiceCategory(readSingleFilter(values, 'service') ?? '')} onClose={() => setServicePickerOpen(false)} /> : null}
    </SafeAreaView>
  );
}

type FilterRowProps = { label: string; values: string[]; selected: string; onSelect: (value: string) => void; styles: ReturnType<typeof createStyles> };

function FilterRow({ label, values, selected, onSelect, styles }: FilterRowProps) {
  return <View style={styles.filterRow}>
    <Text style={styles.filterLabel}>{label}</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {values.map((value) => <EHubChip key={value} label={value} selected={selected === value} onPress={() => onSelect(value)} />)}
    </ScrollView>
  </View>;
}

const createStyles = (colors: AppThemeColors, gutter: number) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  scrollContent: { paddingBottom: 48, alignItems: 'center' },
  hero: { width: '100%', alignItems: 'center', paddingVertical: 34, backgroundColor: '#065f46' },
  heroEyebrow: { color: 'rgba(255,255,255,0.75)', fontSize: 11, fontWeight: '900', letterSpacing: 1.8, textTransform: 'uppercase' },
  heroTitle: { marginTop: 8, color: '#ffffff', fontSize: 30, lineHeight: 35, fontWeight: '900' },
  heroTitleWide: { fontSize: 40, lineHeight: 45 },
  heroBody: { marginTop: 10, maxWidth: 640, color: 'rgba(255,255,255,0.82)', fontSize: 14, lineHeight: 21 },
  body: { maxWidth: '100%', paddingHorizontal: gutter, paddingTop: 18, gap: 16 },
  filters: { padding: 12, gap: 12, borderRadius: 22, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  searchBox: { minHeight: 48, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 14, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.border },
  searchInput: { flex: 1, minHeight: 46, color: colors.text, fontSize: 15 },
  filterRow: { gap: 6 },
  filterLabel: { color: colors.mutedText, fontSize: 11, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 0.8 },
  chips: { gap: 8 },
  count: { color: colors.mutedText, fontSize: 13, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  sponsoredRow: { padding: 12, gap: 8, borderRadius: 22, backgroundColor: colors.warningSurface, borderWidth: 1, borderColor: colors.warningBorder },
  sponsoredTitle: { color: colors.warningText, fontSize: 12, fontWeight: '900', letterSpacing: 0.8, textTransform: 'uppercase' },
  sponsoredNote: { color: colors.secondaryText, fontSize: 12, lineHeight: 17 },
});
