import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from '@/lib/firebaseConfig';
import { eHubService } from './EHubService';
import type {
  EHubDraft, EHubDraftAction, EHubDraftInput, EHubImageScope, EHubProductDraftPayload, EHubProductInput,
  EHubPublicationState, EHubSellerProduct, EHubSellerWorkspace, EHubStore, EHubStoreDraftPayload, EHubStoreInput,
  EHubStoreManager, EHubStoreManagerRequest, EHubStoreManagerResult, EHubStoreStatusRequest,
  EHubCredential, EHubCredentialRequest, EHubManagedEnquiry, EHubPublicCredential, EHubTransferOverview, EHubTransferRequest,
} from '@/lib/types/ehubSeller';
import { EHUB_CREDENTIAL_EVIDENCE_MAX_BYTES, EHUB_CREDENTIAL_EVIDENCE_TYPES } from '@/lib/types/ehubSeller';

const EVIDENCE_EXTENSIONS: { [contentType: string]: string } = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export const EHUB_SELLER_TERMS_URL = 'https://ourlime.com/ehub/terms#seller';
export const EHUB_PROVIDER_TERMS_URL = 'https://ourlime.com/ehub/terms#provider';

export const EMPTY_EHUB_STORE: EHubStoreDraftPayload = {
  storeName: '', description: '', logoUrl: '', coverUrl: '', businessHours: '', sellerPolicies: '', returnPolicy: '', categories: [], services: [], serviceAreas: [],
};
export const EMPTY_EHUB_PRODUCT: EHubProductDraftPayload = {
  productId: null, title: '', description: '', category: '', imageUrl: '', imageUrls: [], price: 0, salePrice: null, inventory: 0,
  brand: '', sku: '', variants: [], sizes: [], colours: [], deliveryAvailable: false, pickupAvailable: false, warrantyInformation: '',
};

/**
 * The website's Seller Center (/profile/ehub/seller) through the ehubApi function, which runs the same
 * /api/ehub/seller route handlers: the server verifies the ID token, seller eligibility, the current agreements and
 * ownership. Images go straight to Storage under ehub/{uid}/{scope}/ like the website's uploads.
 */
export class EHubSellerService {
  private static instance: EHubSellerService;

  private constructor() {}

  public static getInstance(): EHubSellerService {
    if (!EHubSellerService.instance) EHubSellerService.instance = new EHubSellerService();
    return EHubSellerService.instance;
  }

  /** storeId picks one of the owner's storefronts (EHUB_NEW_STORE_ID for one being set up); without it, their first. */
  public getWorkspace(storeId?: string | null): Promise<EHubSellerWorkspace> {
    return eHubService.request<EHubSellerWorkspace>('GET', '/api/ehub/seller', storeId ? { query: `storeId=${encodeURIComponent(storeId)}` } : undefined);
  }

  public saveDraft(input: EHubDraftInput): Promise<EHubDraft> {
    return eHubService.request<EHubDraft>('PUT', '/api/ehub/seller/drafts', { body: input });
  }

  public updateDraftStatus(draftId: string, action: EHubDraftAction): Promise<EHubDraft> {
    return eHubService.request<EHubDraft>('PATCH', '/api/ehub/seller/drafts', { body: { draftId, action } });
  }

  /** Only drafts already in Recently Deleted can be removed for good; the server checks this too. */
  public async permanentlyDeleteDraft(draftId: string): Promise<void> {
    await eHubService.request<null>('DELETE', '/api/ehub/seller/drafts', { query: `draftId=${encodeURIComponent(draftId)}`, allowEmpty: true });
  }

  public async saveStore(input: EHubStoreInput): Promise<EHubStore> {
    const store = await eHubService.request<EHubStore>('PUT', '/api/ehub/seller', { body: input });
    eHubService.clearCaches();
    return store;
  }

  /** Owner: pause, resume, archive or restore a storefront (paused and archived ones leave E-Hub). */
  public async setStoreStatus(request: EHubStoreStatusRequest): Promise<EHubStore> {
    const store = await eHubService.request<EHubStore>('PATCH', '/api/ehub/seller', { body: request });
    eHubService.clearCaches();
    return store;
  }

  public async saveProduct(input: EHubProductInput): Promise<EHubSellerProduct> {
    const product = await eHubService.request<EHubSellerProduct>('PUT', '/api/ehub/seller/products', { body: input });
    eHubService.clearCaches();
    return product;
  }

  /** Publishes or unpublishes a saved product; the route saves the whole product, so every field is sent back. */
  public setPublicationState(product: EHubSellerProduct, publicationState: EHubPublicationState): Promise<EHubSellerProduct> {
    const { condition: _condition, ...payload } = this.toDraftPayload(product);
    return this.saveProduct({ ...payload, storeId: product.storeId, publicationState });
  }

  public async deleteProduct(productId: string): Promise<void> {
    if (!productId) throw new Error('Product is required.');
    await eHubService.request<null>('DELETE', '/api/ehub/seller/products', { query: `productId=${encodeURIComponent(productId)}`, allowEmpty: true });
    eHubService.clearCaches();
  }

  /** The members invited to manage, or managing, one of the owner's storefronts. */
  public listStoreManagers(storeId: string): Promise<EHubStoreManager[]> {
    return eHubService.request<EHubStoreManager[]>('GET', '/api/ehub/seller/managers', { query: `storeId=${encodeURIComponent(storeId)}` });
  }

  /** Owner: invite (by Ourlime username) or revoke. Invitee: accept, decline or leave. The server checks every permission. */
  public manageStoreManagers(request: EHubStoreManagerRequest): Promise<EHubStoreManagerResult> {
    return eHubService.request<EHubStoreManagerResult>('POST', '/api/ehub/seller/managers', { body: request });
  }

  /** Delegation policy v2: a manager holding enquiry.read reads the storefront's enquiries (read only). */
  public listManagedStoreEnquiries(storeId: string): Promise<EHubManagedEnquiry[]> {
    return eHubService.request<EHubManagedEnquiry[]>('GET', '/api/ehub/seller/managers/enquiries', { query: `storeId=${encodeURIComponent(storeId)}` });
  }

  /** Business ownership transfers (EHUB_STOREFRONT_TRANSFER): the caller's latest as an owner and those offered to them. */
  public getTransfers(): Promise<EHubTransferOverview> {
    return eHubService.request<EHubTransferOverview>('GET', '/api/ehub/seller/transfers');
  }

  /** Owner: start or cancel. Recipient: accept (signing the agreement) or decline. The server checks everything. */
  public manageTransfer(request: EHubTransferRequest): Promise<EHubTransferOverview> {
    return eHubService.request<EHubTransferOverview>('POST', '/api/ehub/seller/transfers', { body: request });
  }

  /** Organisational credentials (EHUB_ORG_CREDENTIALS): the owner's documents, reference numbers masked. */
  public listCredentials(): Promise<EHubCredential[]> {
    return eHubService.request<EHubCredential[]>('GET', '/api/ehub/seller/credentials');
  }

  public manageCredentials(request: EHubCredentialRequest): Promise<EHubCredential[]> {
    return eHubService.request<EHubCredential[]>('POST', '/api/ehub/seller/credentials', { body: request });
  }

  /** The public checks for one business; empty while the feature is off. */
  public listPublicCredentials(businessId: string): Promise<EHubPublicCredential[]> {
    if (!businessId) return Promise.resolve([]);
    return eHubService.request<EHubPublicCredential[]>('GET', '/api/ehub/seller/credentials/public', { query: `businessId=${encodeURIComponent(businessId)}` });
  }

  /** Uploads evidence to the owner's private folder (Storage rules: owner-only, create once, PDF/JPEG/PNG up to 10 MB). */
  public async uploadCredentialEvidence(localUri: string, contentType: string, size: number): Promise<string> {
    const ownerId = auth.currentUser?.uid;
    if (!ownerId) throw new Error('Please sign in to upload evidence.');
    if (!(EHUB_CREDENTIAL_EVIDENCE_TYPES as readonly string[]).includes(contentType)) throw new Error('Choose a PDF, JPEG or PNG file.');
    if (size <= 0 || size > EHUB_CREDENTIAL_EVIDENCE_MAX_BYTES) throw new Error('Evidence must be 10 MB or smaller.');
    const blob = await (await fetch(localUri)).blob();
    const path = `ehubCredentialEvidence/${ownerId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${EVIDENCE_EXTENSIONS[contentType]}`;
    try {
      await uploadBytes(ref(storage, path), blob, { contentType });
      return path;
    } catch (error: unknown) {
      console.error('[EHubSellerService.uploadCredentialEvidence] Error:', error instanceof Error ? error.message : 'Unknown error');
      throw new Error('The evidence did not upload. Check your connection and try again.');
    }
  }

  public toDraftPayload(product: EHubSellerProduct): EHubProductDraftPayload {
    return {
      productId: product.id, condition: product.condition ?? null, title: product.title, description: product.description, category: product.category, imageUrl: product.imageUrl ?? '',
      imageUrls: product.imageUrls, price: product.price, salePrice: product.salePrice, inventory: product.inventory, brand: product.brand ?? '',
      sku: product.sku ?? '', variants: product.variants, sizes: product.sizes, colours: product.colours, deliveryAvailable: product.deliveryAvailable,
      pickupAvailable: product.pickupAvailable, warrantyInformation: product.warrantyInformation ?? '',
    };
  }

  public toStoreDraftPayload(store: EHubStore): EHubStoreDraftPayload {
    return {
      storeName: store.storeName, description: store.description, logoUrl: store.logoUrl ?? '', coverUrl: store.coverUrl ?? '', businessHours: store.businessHours,
      sellerPolicies: store.sellerPolicies, returnPolicy: store.returnPolicy, categories: store.categories, services: store.services, serviceAreas: store.serviceAreas,
    };
  }

  public calculateStoreCompletion(form: EHubStoreDraftPayload): number {
    return Math.round(([form.storeName, form.description, form.categories.length, form.logoUrl, form.businessHours, form.sellerPolicies].filter(Boolean).length / 6) * 100);
  }

  public calculateProductCompletion(form: EHubProductDraftPayload): number {
    return Math.round(([form.title, form.description, form.category, form.imageUrl, form.price > 0, form.inventory >= 0].filter(Boolean).length / 6) * 100);
  }

  /** Resizes the picked image to a JPEG (the Storage rules accept raster images up to 8 MB) and returns its URL. */
  public async uploadImage(localUri: string, scope: EHubImageScope): Promise<string> {
    const ownerId = auth.currentUser?.uid;
    if (!ownerId) throw new Error('Please sign in to upload images.');
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const image = await manipulateAsync(localUri, [{ resize: { width: scope === 'product' ? 1600 : 1800 } }], { compress: 0.85, format: SaveFormat.JPEG });
    const blob = await (await fetch(image.uri)).blob();
    if (blob.size > MAX_IMAGE_BYTES) throw new Error('Images must be 8 MB or smaller.');
    const fileId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const storageReference = ref(storage, `ehub/${ownerId}/${scope}/${fileId}.jpg`);
    try {
      await uploadBytes(storageReference, blob, { contentType: 'image/jpeg', customMetadata: { ownerId, scope } });
      return await getDownloadURL(storageReference);
    } catch (error: unknown) {
      console.error('[EHubSellerService.uploadImage] Error:', error instanceof Error ? error.message : 'Unknown error');
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      if (code === 'storage/unauthorized') throw new Error('E-Hub image uploads are not available right now. Please try again later.');
      if (code === 'storage/retry-limit-exceeded' || code === 'storage/canceled') throw new Error('The image did not finish uploading. Check your connection and try again.');
      throw new Error('Unable to upload this image. Please try another one.');
    }
  }
}

export const eHubSellerService = EHubSellerService.getInstance();
