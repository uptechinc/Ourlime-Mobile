// Mirrors the website's eHub types (lib/types/ehubDiscovery.ts and the public parts of lib/types/ehubSeller.ts),
// as returned by the ehubApi function.
import type { RatingDistribution, RatingPublicDisplay } from '@/lib/types/ratings';
import type { EHubProductCondition } from '@/lib/types/ehubSeller';
import type { EHubAvailableDay } from '@/lib/types/ehubQuotes';

export type EHubProviderKind = 'business' | 'professional';

export type EHubProvider = {
  id: string;
  ownerId: string;
  kind: EHubProviderKind;
  name: string;
  description: string;
  categories: string[];
  services: string[];
  location: string;
  serviceAreas: string[];
  nationwide: boolean;
  logoUrl: string | null;
  coverUrl: string | null;
  isVerified: boolean;
  rating: number | null;
  reviewCount: number;
  /** Only while EHUB_RATING_CATEGORY_CONTROLS is on; when withheld, rating is null and the count stays (see ratingDisplayFor). */
  ratingDisplay?: RatingPublicDisplay;
  businessHours: string | null;
  status: 'active';
  offersProducts: boolean;
  offersServices: boolean;
  /** Only on a sponsored-row entry or a provider profile while EHUB_SPONSORED_DISCLOSURES is on and an administrator's marker is active. */
  sponsorship?: EHubSponsorshipDisclosure;
};

/** What a visitor sees about a sponsored placement: the fixed label and the reason it is shown. */
export type EHubSponsorshipDisclosure = { label: 'Sponsored'; disclosure: string };

/** An approved seller-entered category name (EHUB_SELLER_CATEGORY_DISCOVERY); pending and rejected names are never public. */
export type EHubPublicSellerCategory = { key: string; label: string };

export type EHubSellerCategoryStatus = 'pending' | 'approved' | 'rejected';

/** A seller-entered category name as the administrator's review queue shows it. */
export type EHubSellerCategoryReviewItem = {
  key: string;
  /** The most recent spelling a seller saved. */
  sellerLabel: string;
  /** The public label an administrator approved, or null. */
  label: string | null;
  status: EHubSellerCategoryStatus;
  listingCount: number;
  storefrontCount: number;
  reviewedAt: string | null;
  note: string | null;
};
export type EHubSellerCategoryReviewPage = { items: EHubSellerCategoryReviewItem[]; nextCursor: string | null };

/** An administrator's sponsorship marker on a storefront. */
export type EHubSponsorshipRecord = {
  storeId: string;
  storeName: string;
  active: boolean;
  /** True when active and the current time is inside the window. */
  live: boolean;
  disclosure: string;
  startsAt: string | null;
  endsAt: string | null;
  setBy: string | null;
  setAt: string | null;
};
export type EHubSponsorshipChange = { storeId: string; active: false } | { storeId: string; active: true; disclosure: string; startsAt: string; endsAt: string };

export type EHubProviderProduct = { id: string; title: string; imageUrl: string | null; price: number };

export type EHubProviderPage = { providers: EHubProvider[]; nextCursor: string | null; limited: boolean; sponsored?: EHubProvider[] };

/** A picture or PDF a seller shows as an example of their work. */
export type EHubPortfolioKind = 'image' | 'pdf';
export type EHubPortfolioItem = { id: string; title: string; description: string; kind: EHubPortfolioKind; url: string };
/** Changes to one's own portfolio (/api/ehub/seller/portfolio). uploadPath is the file just uploaded to the caller's private folder. */
export type EHubPortfolioRequest =
  | { action: 'add'; storeId: string; uploadPath: string; title: string; description: string }
  | { action: 'update'; storeId: string; itemId: string; title: string; description: string }
  | { action: 'remove'; storeId: string; itemId: string };

export type EHubProviderDetail = EHubProvider & {
  websiteUrl: string | null;
  sellerPolicies: string | null;
  returnPolicy: string | null;
  products: EHubProviderProduct[];
  appointmentHours?: EHubAvailableDay[];
  /** Only while organisational credentials are on: the business whose public credential checks the profile shows. */
  businessId?: string;
  /** Examples of the provider's work; left out when there are none. */
  portfolio?: EHubPortfolioItem[];
};

export type EHubCatalogPage = { products: EHubCatalogProduct[]; nextCursor: string | null; limited: boolean; categoryNames?: string[] };

/** serviceCategory (taxonomy ID) and area (area key) are sent only while EHUB_PROVIDER_PROJECTIONS is on. */
export type EHubProviderFilters = { search?: string; category?: string; location?: string; serviceCategory?: string; area?: string; kind?: EHubProviderKind; minimumRating?: number; weekday?: number; appointmentDate?: string; appointmentTime?: string };

/** 'order' is an order request from the E-Hub cart (see EHubOrderRequest), sent through /api/ehub/order-requests. */
export type EHubEnquiryType = 'service' | 'availability' | 'product' | 'general' | 'order';
export type EHubPlainEnquiryType = Exclude<EHubEnquiryType, 'order'>;
export type EHubEnquiryStatus = 'new' | 'read' | 'replied' | 'closed';

export type EHubOrderFulfilment = 'pickup' | 'delivery';

/** One line of an order request, priced from the product record on the server when the request was sent. */
export type EHubOrderRequestItem = {
  productId: string;
  title: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  selectedVariant: string | null;
  selectedSize: string | null;
  selectedColour: string | null;
};

/** The courier the buyer chose (one of the seller's preferred couriers), as it was when the request was sent. */
export type EHubOrderRequestCourier = { courierId: string; name: string; startingPrice: number | null };

/** An order request: no payment is taken and no stock is held; the seller replies to confirm price, fee and arrangements. */
export type EHubOrderRequest = {
  storeId: string;
  items: EHubOrderRequestItem[];
  subtotal: number;
  currency: 'TTD';
  fulfilment: EHubOrderFulfilment;
  /** null when the buyer leaves delivery to the seller, and always for pickup. */
  courier: EHubOrderRequestCourier | null;
  buyerMessage: string;
};

/** A cart line as the buyer sends it; the server re-reads title, price and stock. */
export type EHubOrderRequestItemInput = {
  productId: string;
  quantity: number;
  selectedVariant: string | null;
  selectedSize: string | null;
  selectedColour: string | null;
};

export type EHubOrderRequestInput = {
  storeId: string;
  items: EHubOrderRequestItemInput[];
  fulfilment: EHubOrderFulfilment;
  courierId: string | null;
  message: string;
  buyerAcknowledgementAccepted: true;
};

/** A courier the buyer can pick for an order request (no contact details; the seller arranges the booking). */
export type EHubOrderCourierOption = {
  id: string;
  name: string;
  description: string;
  serviceAreas: string[];
  islandWide: boolean;
  vehicles: string[];
  speeds: string[];
  startingPrice: number | null;
};

/** What the order request form needs about one storefront. */
export type EHubOrderRequestOptions = { storeId: string; providerId: string; storeName: string; couriers: EHubOrderCourierOption[] };
export type EHubManageableEnquiryStatus = Exclude<EHubEnquiryStatus, 'new'>;
export type EHubEnquiryMode = 'received' | 'sent';

export type EHubEnquiry = {
  id: string;
  senderId: string;
  senderName: string;
  recipientUserId: string;
  providerId: string;
  providerName: string;
  type: EHubEnquiryType;
  message: string;
  status: EHubEnquiryStatus;
  responseMessage: string | null;
  createdAt: string;
  updatedAt: string;
  readAt: string | null;
  repliedAt: string | null;
  closedAt: string | null;
  quoteRequestId: null;
  /** Set only for order requests (type 'order'); missing from servers that predate them. */
  order?: EHubOrderRequest | null;
};

/** An unsent enquiry form kept while the member moves around the app (e.g. to sign in or read the buyer terms). */
export type EHubEnquiryDraft = { type: EHubPlainEnquiryType; message: string; isBuyerAcknowledgementAccepted: boolean };

export type EHubEnquiryInput = { providerId: string; type: EHubPlainEnquiryType; message: string; buyerAcknowledgementAccepted: true };

export type EHubCatalogProduct = {
  id: string;
  condition?: EHubProductCondition | null;
  storeId: string;
  storeName: string;
  title: string;
  description: string;
  category: string;
  imageUrl: string | null;
  imageUrls: string[];
  price: number;
  salePrice: number | null;
  inventory: number;
  brand: string | null;
  sku: string | null;
  variants: string[];
  sizes: string[];
  colours: string[];
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  warrantyInformation: string | null;
  currency: 'TTD';
  publicationState: 'published' | 'hidden';
  createdAt: string;
  updatedAt: string;
  /** The product's own rating (ehubProductReviews), one decimal; null or missing before the first rating or from older servers. */
  rating?: number | null;
  ratingCount?: number;
  /** Star counts keyed '1' to '5'. */
  ratingDistribution?: RatingDistribution;
  /** Only while EHUB_RATING_CATEGORY_CONTROLS is on. When withheld, rating is null and the distribution zeroed; the count stays. */
  ratingDisplay?: RatingPublicDisplay;
};

export type EHubPublicStoreSummary = {
  id: string;
  businessId: string;
  /** The id of the seller's public storefront page. Older servers leave it out; fall back to businessId. */
  providerId?: string;
  storeName: string;
  description: string;
  logoUrl: string | null;
  location: string;
  isVerified: boolean;
  rating: number | null;
  reviewCount: number;
  /** Only while EHUB_RATING_CATEGORY_CONTROLS is on; when withheld, rating is null and the count stays. */
  ratingDisplay?: RatingPublicDisplay;
  sellerPolicies: string;
  returnPolicy: string;
};

export type EHubProductDetail = {
  product: EHubCatalogProduct;
  store: EHubPublicStoreSummary;
  moreFromSeller: EHubCatalogProduct[];
  relatedProducts: EHubCatalogProduct[];
};
