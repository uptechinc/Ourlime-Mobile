import { useCallback, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Building2, ChevronRight, Wrench, Eye, FilePenLine, FileText, Inbox, LayoutDashboard, Lock, Package, Settings, Store, Trash2, Truck } from 'lucide-react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import PageHeader from '@/components/ui/PageHeader';
import EHubSectionNav from '@/components/ehub/EHubSectionNav';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { useEHubSellerCenter } from '@/lib/hooks/useEHubSellerCenter';
import { getEHubTermsRoute } from '@/lib/services/EHubService';
import type { EHubDraft, EHubPublicationState, EHubSellerProduct } from '@/lib/types/ehubSeller';
import { EHubEmptyState, EHubNotice, useEHubLayout } from '@/components/ehub/EHubParts';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import { EHubSellerCenterSkeleton, EHubSellerSectionSkeleton } from '@/components/ehub/EHubSkeletons';
import EHubSellerStorefront, { STOREFRONT_SERVICES_STEP } from '@/components/ehub/EHubSellerStorefront';
import { EHubPortfolioPanel } from '@/components/ehub/portfolio/EHubPortfolioPanel';
import EHubSellerProducts from '@/components/ehub/EHubSellerProducts';
import EHubSellerDrafts from '@/components/ehub/EHubSellerDrafts';
import EHubSellerStoreSwitcher from '@/components/ehub/EHubSellerStoreSwitcher';
import { EHubStoreStatusBanner, EHubStoreStatusPanel } from '@/components/ehub/EHubStoreStatusPanel';
import { EHubManagedStoresPanel, EHubManagerOverview, EHubStoreManagersPanel } from '@/components/ehub/EHubSellerManagers';
import { EHubCredentialsPanel } from '@/components/ehub/credentials/EHubCredentialsPanel';
import { EHubIncomingTransfersPanel, EHubStorefrontTransferPanel } from '@/components/ehub/transfer/EHubStorefrontTransferPanel';
import EHubSellerGrowPanel from '@/components/ehub/grow/EHubSellerGrowPanel';
import EHubSellerExportButton from '@/components/ehub/export/EHubSellerExportButton';
import { EHubSellerQuoteInsights } from '@/components/ehub/quotes/EHubSellerQuoteInsights';
import EHubProviderAvailability from '@/components/ehub/quotes/EHubProviderAvailability';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { EHUB_PROVIDER_DECLARATION_VERSION } from '@/lib/types/ehubSeller';
import { EHUB_NEW_STORE_ID } from '@/lib/types/ehubSeller';
import { findEHubRegulatedCategory } from '@/lib/utils/ehubRegulatedCategories';

type SellerSection = 'overview' | 'storefront' | 'products' | 'drafts' | 'settings';
type Confirmation =
  | { kind: 'deleteProduct'; product: EHubSellerProduct }
  | { kind: 'productState'; product: EHubSellerProduct; state: EHubPublicationState }
  | { kind: 'deleteDraft'; draft: EHubDraft; permanent: boolean };

/** A regulated listing waits for staff approval unless it was already approved for the same regulated category. */
function needsListingReview(product: EHubSellerProduct): boolean {
  const regulated = findEHubRegulatedCategory(product.category);
  if (!regulated) return false;
  return !(product.listingReview?.status === 'approved' && product.listingReview.regulatedCategory === regulated.label);
}

const SECTIONS: SellerSection[] = ['overview', 'storefront', 'products', 'drafts', 'settings'];

function readSection(value: string | undefined): SellerSection {
  return SECTIONS.find((section) => section === value) ?? 'overview';
}

/**
 * The website's Seller Center (/profile/ehub/seller): overview, guided storefront setup with the seller agreements,
 * products (create, edit, publish, unpublish, delete), autosaved drafts with Recently Deleted, and a link to the
 * enquiry inbox. Publishing and deleting ask first; the server repeats every eligibility and ownership check.
 */
export default function EHubSellerCenterScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ section?: string; intent?: string }>();
  const { colors } = useAppTheme();
  const { profile, loading: profileLoading } = usePageAccess();
  const layout = useEHubLayout();
  const styles = useMemo(() => createStyles(colors, layout.gutter), [colors, layout.gutter]);
  const center = useEHubSellerCenter(profile?.uid ?? null);
  const [section, setSection] = useState<SellerSection>(readSection(params.section));
  const [productsKey, setProductsKey] = useState(0);
  const [productsStartEditing, setProductsStartEditing] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  // Which storefront step opens next: "Offer services" opens straight on the services fields.
  const [storefrontStep, setStorefrontStep] = useState(0);
  const [storefrontKey, setStorefrontKey] = useState(0);
  const { workspace, refresh } = center;
  // Coming back from the business account screen (or anywhere else) reloads eligibility; the first focus is the initial load.
  const hasFocused = useRef(false);
  useFocusEffect(useCallback(() => {
    if (hasFocused.current && profile?.uid) void refresh();
    hasFocused.current = true;
  }, [profile?.uid, refresh]));
  // Arriving from "Offer your services" shows how a plumber, designer or other professional gets listed.
  const [isServicesGuideOpen, setIsServicesGuideOpen] = useState(params.intent === 'services');
  const hasBusiness = workspace?.eligibility.hasBusiness ?? false;
  const activeDrafts = workspace?.drafts.filter((draft) => draft.status === 'active') ?? [];
  const deletedDrafts = workspace?.drafts.filter((draft) => draft.status === 'deleted') ?? [];
  const publishedProducts = workspace?.products.filter((product) => product.publicationState === 'published') ?? [];
  // A member managing someone else's storefront works on its products and their own drafts only.
  const isManager = workspace?.role === 'manager';
  // Staff (the store role matrix) edit hidden listings only; older servers send no allowedActions.
  const canPublishListings = !workspace?.allowedActions || workspace.allowedActions.includes('listing.publish');
  const canDeleteListings = workspace?.allowedActions ? workspace.allowedActions.includes('listing.delete') : !isManager || Boolean(workspace?.permissions?.includes('listing.delete'));

  const handleSectionChange = (nextSection: SellerSection) => {
    if (nextSection === 'products') { setProductsStartEditing(false); setProductsKey((key) => key + 1); }
    if (nextSection === 'storefront') { setStorefrontStep(0); setStorefrontKey((key) => key + 1); }
    setSection(nextSection);
  };

  /** Opens the chosen storefront's setup on its services step (a new storefront when the owner has none yet). */
  const handleOfferServices = () => {
    setStorefrontStep(STOREFRONT_SERVICES_STEP);
    setStorefrontKey((key) => key + 1);
    setSection('storefront');
  };

  const handleResumeDraft = (draft: EHubDraft) => {
    center.resumeDraft(draft);
    if (draft.type === 'product') { setProductsStartEditing(true); setProductsKey((key) => key + 1); }
    setSection(draft.type === 'storefront' ? 'storefront' : 'products');
  };

  const handleSelectStore = async (storeId: string) => {
    if (await center.selectStore(storeId)) setSection(storeId === EHUB_NEW_STORE_ID ? 'storefront' : 'overview');
  };

  const handleConfirm = async () => {
    if (!confirmation) return;
    if (confirmation.kind === 'deleteProduct') await center.deleteProduct(confirmation.product);
    else if (confirmation.kind === 'productState') await center.setProductState(confirmation.product, confirmation.state);
    else await center.deleteDraft(confirmation.draft, confirmation.permanent);
    setConfirmation(null);
  };

  const header = <><PageHeader title="Seller Center" onBackPress={() => router.back()} /><EHubSectionNav currentLabel="Seller Center" /></>;
  if (!profile) {
    return <SafeAreaView /* discipline-exempt safe-area-edges: the page header applies the top inset */ edges={['left', 'right']} style={styles.screen}>{header}{profileLoading ? <EHubSellerCenterSkeleton section={section} /> : <View style={[styles.body, { width: layout.contentWidth }]}>
      <EHubEmptyState icon={<Lock size={38} color={colors.mutedText} />} title="Sign in to grow on E-Hub" body="Set up a storefront, list products and answer enquiries." actionLabel="Sign in" onAction={() => router.push('/(auth)/login')} />
    </View>}</SafeAreaView>;
  }

  type NavigationItem = { id: SellerSection; label: string; icon: (color: string) => ReactNode };
  const allNavigationItems: NavigationItem[] = [
    { id: 'overview', label: 'Overview', icon: (color) => <LayoutDashboard size={17} color={color} /> },
    { id: 'storefront', label: 'My Storefront', icon: (color) => <Store size={17} color={color} /> },
    { id: 'products', label: 'Products', icon: (color) => <Package size={17} color={color} /> },
    { id: 'drafts', label: 'Drafts', icon: (color) => <FileText size={17} color={color} /> },
    { id: 'settings', label: 'Settings', icon: (color) => <Settings size={17} color={color} /> },
  ];
  const navigationItems = allNavigationItems.filter((item) => !isManager || item.id === 'overview' || item.id === 'products' || item.id === 'drafts');
  const navigation = <ScrollView horizontal={!layout.isWide} scrollEnabled={!layout.isWide} showsHorizontalScrollIndicator={false} style={layout.isWide ? styles.rail : styles.tabsScroll} contentContainerStyle={layout.isWide ? styles.railContent : styles.tabs}>
    {layout.isWide ? <Text style={styles.railLabel}>Seller Center</Text> : null}
    {navigationItems.map((item) => {
      const isSelected = section === item.id;
      return <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: isSelected }} onPress={() => handleSectionChange(item.id)} style={[styles.navItem, isSelected ? styles.navItemActive : null]}>
        {item.icon(isSelected ? '#ffffff' : colors.icon)}<Text style={[styles.navText, isSelected ? styles.navTextActive : null]}>{item.label}</Text>
      </Pressable>;
    })}
    {!isManager ? <Pressable accessibilityRole="link" onPress={() => router.push('/ehub/enquiries?mode=received' as Href)} style={styles.navItem}><Inbox size={17} color={colors.icon} /><Text style={styles.navText}>Enquiries</Text></Pressable> : null}
  </ScrollView>;

  const confirmCopy = confirmation?.kind === 'deleteProduct'
    ? { type: 'danger' as const, title: 'Delete this product?', message: 'This removes the product from your E-Hub catalog. This action cannot be undone.', confirmText: 'Delete product' }
    : confirmation?.kind === 'productState'
      ? confirmation.state === 'published'
        ? needsListingReview(confirmation.product)
          ? { type: 'info' as const, title: 'Send this product for review?', message: `${findEHubRegulatedCategory(confirmation.product.category)?.label ?? 'Regulated'} listings are checked by Ourlime staff first. It is published once approved.`, confirmText: 'Send for review' }
          : { type: 'info' as const, title: 'Publish this product?', message: 'Buyers will see it in the E-Hub catalog and on your storefront.', confirmText: 'Publish' }
        : confirmation.product.listingReview?.status === 'pending'
          ? { type: 'warning' as const, title: 'Withdraw from review?', message: 'The product stays unpublished and leaves the review queue. You can send it again later.', confirmText: 'Withdraw' }
          : { type: 'warning' as const, title: 'Unpublish this product?', message: 'It leaves the public catalog. You can publish it again at any time.', confirmText: 'Unpublish' }
      : confirmation?.kind === 'deleteDraft' && confirmation.permanent
        ? { type: 'danger' as const, title: 'Permanently delete draft?', message: 'This draft will be permanently removed and cannot be recovered.', confirmText: 'Delete permanently' }
        : { type: 'warning' as const, title: 'Move draft to Recently Deleted?', message: 'You can restore this draft for 30 days before it is eligible for permanent removal.', confirmText: 'Delete draft' };

  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the page header applies the top inset */ edges={['left', 'right']} style={styles.screen}>
      {header}
      <KeyboardSafeView style={styles.flex}>
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={center.isRefreshing} onRefresh={() => void center.refresh()} tintColor={colors.accent} />} contentContainerStyle={styles.scrollContent}>
          <View style={[styles.body, { width: layout.contentWidth }, layout.isWide ? styles.bodyWide : null]}>
            {navigation}
            <View style={styles.main}>
              {center.notice ? <EHubNotice tone={center.notice.tone} text={center.notice.text} actionLabel="Dismiss" onAction={() => center.setNotice(null)} /> : null}
              {center.loadError ? <EHubNotice tone="error" text={center.loadError} actionLabel="Try again" onAction={() => void center.refresh()} /> : null}
              {isServicesGuideOpen && !isManager ? <View style={styles.servicesGuide}>
                <View style={styles.servicesGuideTop}>
                  <View style={styles.servicesGuideIcon}><Wrench size={18} color={colors.successText} /></View>
                  <View style={styles.flex}>
                    <Text style={styles.servicesGuideTitle}>Register as a service professional</Text>
                    <Text style={styles.servicesGuideText}>Plumbers, masons, electricians, web and graphic designers and other pros are listed in E-Hub's professionals directory, where people can send you enquiries.</Text>
                  </View>
                </View>
                {[
                  { label: 'Set up your business account. A sole trader or freelancer counts.', isDone: hasBusiness },
                  { label: workspace?.stores.length ? `Choose the storefront to list your services under in "Your storefronts" above (or tap New storefront), then tap "Add services".` : 'Tap "Add services" to set up your storefront with the services you offer.', isDone: false },
                  { label: 'Add each service you offer (for example Pressure washing) and the areas you cover, accept the Provider Declaration and publish. You then appear under Professionals.', isDone: Boolean(workspace?.store?.services.length) },
                ].map((item, index) => <View key={item.label} style={styles.servicesGuideStep}>
                  <Text style={[styles.servicesGuideNumber, item.isDone ? styles.servicesGuideNumberDone : null]}>{item.isDone ? '✓' : index + 1}</Text>
                  <Text style={styles.servicesGuideStepText}>{item.label}</Text>
                </View>)}
                <View style={styles.servicesGuideActions}>
                  {hasBusiness
                    ? <SellerButton compact label={workspace?.store ? `Add services to ${workspace.store.storeName}` : 'Add services'} icon={<Wrench size={16} color="#ffffff" />} onPress={handleOfferServices} />
                    : <SellerButton compact label="Set up business account" icon={<Building2 size={16} color="#ffffff" />} onPress={() => router.push('/ehub/business-account' as Href)} />}
                  <SellerButton compact variant="secondary" label="Hide" onPress={() => setIsServicesGuideOpen(false)} />
                </View>
              </View> : null}
              {workspace?.eligibility.reason ? <View style={styles.eligibility}>
                <Text style={styles.eligibilityTitle}>Seller eligibility required</Text>
                <Text style={styles.eligibilityText}>{workspace.eligibility.reason}</Text>
                {!workspace.eligibility.hasBusiness && !workspace.eligibility.isRestricted && !isServicesGuideOpen ? <View style={styles.eligibilityAction}>
                  <SellerButton compact label="Set up business account" icon={<Building2 size={16} color="#ffffff" />} onPress={() => router.push('/ehub/business-account' as Href)} />
                </View> : null}
              </View> : null}
              {!center.isLoading && workspace && (workspace.stores.length > 0 || workspace.selectedStoreId === EHUB_NEW_STORE_ID)
                ? <EHubSellerStoreSwitcher workspace={workspace} isWorking={center.isWorking} canAddStore={!workspace.eligibility.reason && !isManager} onSelect={(storeId) => void handleSelectStore(storeId)} />
                : null}
              {!center.isLoading && workspace ? <EHubManagedStoresPanel managedStores={workspace.managedStores ?? []} selectedStoreId={isManager ? workspace.selectedStoreId : null}
                onOpen={(storeId) => void handleSelectStore(storeId)} onChanged={center.updateManagedStores} /> : null}
              {/* Business transfers offered to this member (EHUB_STOREFRONT_TRANSFER; renders nothing while it is off). */}
              {!center.isLoading && workspace ? <EHubIncomingTransfersPanel /> : null}
              {/* In the owner's Settings the status panel says the same thing (with the Restore/Resume button), so the banner steps aside there. */}
              {!center.isLoading && workspace?.store && workspace.selectedStoreId === workspace.store.id && !(section === 'settings' && !isManager)
                ? <EHubStoreStatusBanner status={workspace.store.status} isManager={isManager} /> : null}
              {center.isLoading ? <EHubSellerSectionSkeleton section={section} /> : <>
                {section === 'overview' && isManager && workspace?.store ? <EHubManagerOverview store={workspace.store} publishedCount={publishedProducts.length} draftCount={activeDrafts.length}
                  isWorking={center.isWorking} onManageProducts={() => handleSectionChange('products')}
                  onViewStorefront={() => router.push(`/ehub/providers/${encodeURIComponent(workspace.store?.providerId || workspace.store?.businessId || '')}` as Href)}
                  onBackToOwnSellerCenter={() => { void center.openOwnSellerCenter().then((opened) => { if (opened) setSection('overview'); }); }}
                  role={workspace.storeRole === 'staff' ? 'staff' : 'manager'} permissions={workspace.permissions ?? []} agreementRequired={workspace.managerAgreementRequired === true} onAgreementAccepted={() => void center.refresh()} /> : null}
                {section === 'overview' && !isManager ? <View style={styles.section}>
                  <View style={styles.top}>
                    <View style={styles.flex}>
                      <Text style={styles.eyebrow}>E-Hub Seller Center</Text>
                      <Text style={styles.pageTitle}>Manage your business</Text>
                      <Text style={styles.muted}>Storefront, catalog, drafts, and enquiries in one focused workspace.</Text>
                    </View>
                    {workspace?.store ? <SellerButton compact variant="secondary" label="View public storefront" icon={<Eye size={16} color={colors.text} />} onPress={() => router.push(`/ehub/providers/${encodeURIComponent(workspace.store?.providerId || workspace.store?.businessId || '')}` as Href)} /> : null}
                  </View>
                  <View style={[styles.metrics, layout.isTablet ? styles.metricsRow : null]}>
                    <Metric styles={styles} icon={<Package size={20} color={colors.accentText} />} value={String(publishedProducts.length)} label="Published" />
                    <Metric styles={styles} icon={<FilePenLine size={20} color={colors.accentText} />} value={String(activeDrafts.length)} label="Drafts" />
                    <Metric styles={styles} icon={<Inbox size={20} color={colors.accentText} />} value="Open inbox" label="Enquiries" onPress={() => router.push('/ehub/enquiries?mode=received' as Href)} />
                  </View>
                  {profile?.uid && workspace?.store?.status === 'active' && workspace.store.services.length > 0
                    && workspace.store.providerDeclarationVersion === EHUB_PROVIDER_DECLARATION_VERSION
                    ? <EHubSellerQuoteInsights key={`${profile.uid}:${workspace.store.id}`} userId={profile.uid} providerId={workspace.store.id} /> : null}
                  <Text style={styles.subTitle}>Manage your business</Text>
                  <View style={styles.destinations}>
                    <Destination styles={styles} colors={colors} icon={<Store size={20} color={colors.accentText} />} title="My Storefront" description={workspace?.store ? 'Edit business information and branding' : 'Set up your storefront to start selling'} onPress={() => handleSectionChange('storefront')} />
                    <Destination styles={styles} colors={colors} icon={<Package size={20} color={colors.accentText} />} title="Manage Products" description="Add, edit, and organize your catalog" onPress={() => handleSectionChange('products')} />
                    <Destination styles={styles} colors={colors} icon={<Wrench size={20} color={colors.accentText} />} title="Offer services" description={workspace?.store?.services.length ? `${workspace.store.services.join(', ')}. Edit your services and areas` : 'Pressure washing, landscaping, design… get listed under Professionals'} onPress={handleOfferServices} />
                    <Destination styles={styles} colors={colors} icon={<FileText size={20} color={colors.accentText} />} title="Saved Drafts" description="Continue unfinished storefronts or products" onPress={() => handleSectionChange('drafts')} />
                    <Destination styles={styles} colors={colors} icon={<Trash2 size={20} color={colors.accentText} />} title="Recently Deleted" description={`${deletedDrafts.length} recoverable draft${deletedDrafts.length === 1 ? '' : 's'}`} onPress={() => handleSectionChange('drafts')} />
                  </View>
                </View> : null}
                {section === 'storefront' && !isManager ? <EHubSellerStorefront key={`${workspace?.selectedStoreId ?? 'first'}_${storefrontKey}`} initialStep={storefrontStep} center={center} isTablet={layout.isTablet} onPublished={() => setSection('overview')} /> : null}
                {section === 'storefront' && !isManager && workspace?.store && workspace.selectedStoreId === workspace.store.id
                  ? <EHubPortfolioPanel key={`portfolio:${workspace.store.id}`} storeId={workspace.store.id} /> : null}
                {section === 'products' ? <EHubSellerProducts key={productsKey} center={center} isTablet={layout.isTablet} startEditing={productsStartEditing} canPublish={canPublishListings}
                  onPreview={(productId) => router.push(`/ehub/products/${encodeURIComponent(productId)}` as Href)}
                  onRequestStateChange={(product, state) => setConfirmation({ kind: 'productState', product, state })}
                  onRequestDelete={canDeleteListings ? (product) => setConfirmation({ kind: 'deleteProduct', product }) : undefined} /> : null}
                {section === 'drafts' ? <EHubSellerDrafts activeDrafts={activeDrafts} deletedDrafts={deletedDrafts} isWorking={center.isWorking} onResume={handleResumeDraft}
                  onRequestDelete={(draft, permanent) => setConfirmation({ kind: 'deleteDraft', draft, permanent })} onRestore={(draft) => void center.restoreDraft(draft)} /> : null}
                {section === 'settings' && !isManager && workspace?.store?.status === 'active' && workspace.store.services.length > 0
                  && workspace.store.providerDeclarationVersion === EHUB_PROVIDER_DECLARATION_VERSION
                  ? <EHubProviderAvailability key={`availability:${workspace.store.id}`} providerId={workspace.store.id} /> : null}
                {section === 'settings' && !isManager && workspace?.store && workspace.selectedStoreId === workspace.store.id
                  ? <EHubStoreStatusPanel store={workspace.store} isWorking={center.isWorking} onChange={center.setStoreStatus} /> : null}
                {section === 'settings' && !isManager && workspace?.store && workspace.selectedStoreId === workspace.store.id
                  ? <EHubStoreManagersPanel key={`managers:${workspace.store.id}`} storeId={workspace.store.id} /> : null}
                {section === 'settings' && !isManager ? <View style={styles.card}>
                  <Text style={styles.cardTitle}>Seller settings</Text>
                  <Text style={styles.muted}>Seller eligibility, identity verification, and business ownership remain managed by your Ourlime account.</Text>
                  <View style={styles.buttonRow}>
                    <SellerButton label="Business account" icon={<Building2 size={17} color="#ffffff" />} onPress={() => router.push('/ehub/business-account' as Href)} />
                    <SellerButton label="Seller terms" variant="secondary" onPress={() => router.push(getEHubTermsRoute('seller') as Href)} />
                  </View>
                  <Text style={styles.cardTitle}>Preferred couriers</Text>
                  <Text style={styles.muted}>Optional. Pick up to five couriers you trust; buyers see them on your products and can still choose another.</Text>
                  <View style={styles.buttonRow}>
                    <SellerButton label="Choose couriers" variant="secondary" icon={<Truck size={17} color={colors.text} />} onPress={() => router.push('/market/couriers/preferences' as Href)} />
                  </View>
                </View> : null}
                {/* Round 3 seller governance; each panel renders nothing while its flag is off. */}
                {section === 'settings' && !isManager && workspace?.eligibility.hasBusiness ? <EHubCredentialsPanel /> : null}
                {section === 'settings' && !isManager && workspace?.eligibility.hasBusiness && workspace.stores.length > 0 ? <EHubStorefrontTransferPanel /> : null}
                {/* Grow (EHUB_GROW_SHOWCASES) and seller data export (EHUB_RETENTION); each renders nothing while its flag is off. */}
                {section === 'settings' && !isManager && workspace?.store ? <EHubSellerGrowPanel key={`grow:${workspace.store.id}`} storeId={workspace.store.id} /> : null}
                {section === 'settings' && !isManager && workspace?.eligibility.hasBusiness ? <EHubSellerExportButton /> : null}
              </>}
            </View>
          </View>
          <CopyrightFooter />
        </ScrollView>
      </KeyboardSafeView>
      <CustomModal visible={confirmation !== null} type={confirmCopy.type} title={confirmCopy.title} message={confirmCopy.message} confirmText={confirmCopy.confirmText} cancelText="Cancel"
        isLoading={center.isWorking} onConfirm={() => void handleConfirm()} onCancel={() => setConfirmation(null)} onClose={() => { if (!center.isWorking) setConfirmation(null); }} />
    </SafeAreaView>
  );
}

type SectionStyles = ReturnType<typeof createStyles>;

function Metric({ styles, icon, value, label, onPress }: { styles: SectionStyles; icon: ReactNode; value: string; label: string; onPress?: () => void }) {
  const content = <>{icon}<Text style={styles.metricValue}>{value}</Text><Text style={styles.small}>{label}</Text></>;
  return onPress ? <Pressable accessibilityRole="link" onPress={onPress} style={styles.metric}>{content}</Pressable> : <View style={styles.metric}>{content}</View>;
}

function Destination({ styles, colors, icon, title, description, onPress }: { styles: SectionStyles; colors: AppThemeColors; icon: ReactNode; title: string; description: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={styles.destination}>
    {icon}
    <View style={styles.flex}><Text style={styles.destinationTitle}>{title}</Text><Text style={styles.small}>{description}</Text></View>
    <ChevronRight size={19} color={colors.mutedText} />
  </Pressable>;
}

const createStyles = (colors: AppThemeColors, gutter: number) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1, minWidth: 0 },
  scrollContent: { paddingBottom: 56, alignItems: 'center' },
  body: { alignSelf: 'center', paddingHorizontal: gutter, paddingTop: 16, gap: 16 },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 22 },
  main: { flex: 1, minWidth: 0, gap: 16 },
  tabsScroll: { flexGrow: 0, marginHorizontal: -gutter },
  tabs: { paddingHorizontal: gutter, gap: 8 },
  rail: { width: 220, flexGrow: 0, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  railContent: { padding: 10, gap: 4 },
  railLabel: { paddingHorizontal: 10, paddingVertical: 8, color: colors.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.6, textTransform: 'uppercase' },
  navItem: { minHeight: 44, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 13, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  navItemActive: { backgroundColor: '#047857', borderColor: '#047857' },
  navText: { color: colors.secondaryText, fontSize: 14, fontWeight: '800' },
  navTextActive: { color: '#ffffff' },
  servicesGuide: { padding: 16, gap: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.successSurface },
  servicesGuideTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  servicesGuideIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  servicesGuideTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  servicesGuideText: { marginTop: 3, color: colors.secondaryText, fontSize: 13, lineHeight: 19 },
  servicesGuideStep: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  servicesGuideNumber: { width: 24, height: 24, borderRadius: 12, overflow: 'hidden', textAlign: 'center', lineHeight: 24, fontSize: 12, fontWeight: '900', color: colors.accentText, backgroundColor: colors.surface },
  servicesGuideNumberDone: { color: colors.onAccent, backgroundColor: colors.accent },
  servicesGuideStepText: { flex: 1, color: colors.secondaryText, fontSize: 13, lineHeight: 19 },
  servicesGuideActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  eligibility: { padding: 16, gap: 4, borderRadius: 18, borderWidth: 1, borderColor: colors.warningText, backgroundColor: colors.warningSurface },
  eligibilityTitle: { color: colors.warningText, fontSize: 15, fontWeight: '900' },
  eligibilityText: { color: colors.warningText, fontSize: 14, lineHeight: 20 },
  eligibilityAction: { marginTop: 8, flexDirection: 'row' },
  section: { gap: 16 },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  eyebrow: { color: colors.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.6, textTransform: 'uppercase' },
  pageTitle: { marginTop: 3, color: colors.text, fontSize: 27, fontWeight: '900' },
  subTitle: { marginTop: 6, color: colors.text, fontSize: 18, fontWeight: '900' },
  muted: { marginTop: 4, color: colors.mutedText, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mutedText, fontSize: 13 },
  metrics: { gap: 10 },
  metricsRow: { flexDirection: 'row' },
  metric: { flex: 1, padding: 16, gap: 6, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  metricValue: { marginTop: 4, color: colors.text, fontSize: 22, fontWeight: '900' },
  destinations: { gap: 10 },
  destination: { minHeight: 76, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  destinationTitle: { color: colors.text, fontSize: 16, fontWeight: '900' },
  card: { padding: 20, gap: 6, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTitle: { color: colors.text, fontSize: 22, fontWeight: '900' },
  buttonRow: { marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
});
