import { ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from '@/lib/firebaseConfig';
import { eHubService } from './EHubService';
import type { EHubPortfolioItem, EHubPortfolioKind, EHubPortfolioRequest } from '@/lib/types/ehubDiscovery';

/** The same limits as the website's lib/ehub/EHubPortfolioPolicy.ts; the server checks them again. */
export const EHUB_PORTFOLIO_MAX_ITEMS = 12;
export const EHUB_PORTFOLIO_TITLE_MAX = 80;
export const EHUB_PORTFOLIO_DESCRIPTION_MAX = 500;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PICTURE_WIDTH = 2048;
const ROUTE = '/api/ehub/seller/portfolio';

/** A file the seller just picked. width is the picture's own width, when the picker tells it. */
export type EHubPortfolioFile = { uri: string; name: string; kind: EHubPortfolioKind; width?: number };

/** The seller's own portfolio. Members read it with the provider page. */
export class EHubPortfolioService {
  private static instance: EHubPortfolioService;

  private constructor() {}

  public static getInstance(): EHubPortfolioService {
    if (!EHubPortfolioService.instance) EHubPortfolioService.instance = new EHubPortfolioService();
    return EHubPortfolioService.instance;
  }

  public list(storeId: string): Promise<EHubPortfolioItem[]> {
    return eHubService.request<EHubPortfolioItem[]>('GET', ROUTE, { query: `storeId=${encodeURIComponent(storeId)}` });
  }

  public manage(request: EHubPortfolioRequest): Promise<EHubPortfolioItem[]> {
    return eHubService.request<EHubPortfolioItem[]>('POST', ROUTE, { body: request });
  }

  /** Uploads to the member's private folder; the server publishes the file when the item is added. Pictures are saved again as JPEGs, which also drops their location. */
  public async upload(file: EHubPortfolioFile): Promise<string> {
    const ownerId = auth.currentUser?.uid;
    if (!ownerId) throw new Error('Please sign in to upload files.');
    const isPdf = file.kind === 'pdf';
    const blob = await (await fetch(isPdf ? file.uri : await this.toJpeg(file))).blob();
    if (blob.size <= 0 || blob.size > MAX_BYTES) throw new Error('Files can be up to 10 MB.');
    const path = `ehubCredentialEvidence/${ownerId}/portfolio_${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${isPdf ? 'pdf' : 'jpg'}`;
    try {
      await uploadBytes(ref(storage, path), blob, { contentType: isPdf ? 'application/pdf' : 'image/jpeg' });
      return path;
    } catch (error: unknown) {
      console.error('[EHubPortfolioService.upload] Error:', error instanceof Error ? error.message : 'Unknown error');
      throw new Error('The file did not upload. Check your connection and try again.');
    }
  }

  private async toJpeg(file: EHubPortfolioFile): Promise<string> {
    try {
      const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
      const actions = file.width && file.width <= MAX_PICTURE_WIDTH ? [] : [{ resize: { width: MAX_PICTURE_WIDTH } }];
      return (await manipulateAsync(file.uri, actions, { compress: 0.85, format: SaveFormat.JPEG })).uri;
    } catch (error: unknown) {
      console.error('[EHubPortfolioService.toJpeg] Error:', error instanceof Error ? error.message : 'Unknown error');
      throw new Error('This picture could not be opened. Choose another one.');
    }
  }
}

export const eHubPortfolioService = EHubPortfolioService.getInstance();
