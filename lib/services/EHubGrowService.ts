import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { eHubService, EHubError, type EHubMethod } from '@/lib/services/EHubService';
import { contentDraftService } from '@/lib/services/ContentDraftService';
import { TemporaryShareCleanup, shareTemporaryFile, type TemporaryShareFiles, type TemporaryShareOutcome } from '@/lib/utils/projectTemporaryShare';
import type {
  EHubFollowedStore, EHubFollowResult, EHubProviderGrow, EHubSellerExport, EHubSellerGrow, EHubSellerGrowRequest, EHubShowcaseDecisionRequest, EHubShowcaseReview,
} from '@/lib/types/ehubGrow';

const DEVICE_FILES: TemporaryShareFiles = {
  makeDirectory: (uri) => FileSystem.makeDirectoryAsync(uri, { intermediates: true }),
  write: (uri, contents) => FileSystem.writeAsStringAsync(uri, contents, { encoding: FileSystem.EncodingType.UTF8 }),
  remove: (uri) => FileSystem.deleteAsync(uri, { idempotent: true }),
  list: (uri) => FileSystem.readDirectoryAsync(uri),
  sharingAvailable: () => Sharing.isAvailableAsync(),
  share: async (uri, options) => { await Sharing.shareAsync(uri, options); },
};
/** Removes Android share folders on the next export; ProjectExportService's startup sweep removes any stale export-* folder. */
const shareCleanup = new TemporaryShareCleanup(DEVICE_FILES);

/**
 * eHub Grow (EHUB_GROW_SHOWCASES) and the seller data export (EHUB_RETENTION) through the app's ehubApi gateway, which
 * runs the website's /api/ehub/grow/** and /api/ehub/seller/export routes. Each answers 404 while its flag is off.
 */
export class EHubGrowService {
  private static instance: EHubGrowService;

  private constructor() {}

  public static getInstance(): EHubGrowService {
    if (!EHubGrowService.instance) EHubGrowService.instance = new EHubGrowService();
    return EHubGrowService.instance;
  }

  public getProviderGrow(providerId: string): Promise<EHubProviderGrow> {
    return this.call<EHubProviderGrow>('GET', '/api/ehub/grow', { query: `providerId=${encodeURIComponent(providerId)}` });
  }

  public setFollow(action: 'follow' | 'unfollow', target: { providerId?: string; storeId?: string }): Promise<EHubFollowResult> {
    return this.call<EHubFollowResult>('POST', '/api/ehub/grow/follows', { body: { action, ...target } });
  }

  public listFollowedStores(): Promise<EHubFollowedStore[]> {
    return this.call<EHubFollowedStore[]>('GET', '/api/ehub/grow/follows');
  }

  public getSellerGrow(storeId: string): Promise<EHubSellerGrow> {
    return this.call<EHubSellerGrow>('GET', '/api/ehub/grow/seller', { query: `storeId=${encodeURIComponent(storeId)}` });
  }

  public manageSellerGrow(body: EHubSellerGrowRequest): Promise<EHubSellerGrow> {
    return this.call<EHubSellerGrow>('POST', '/api/ehub/grow/seller', { body });
  }

  public getShowcaseReview(): Promise<EHubShowcaseReview> {
    return this.call<EHubShowcaseReview>('GET', '/api/ehub/grow/showcases');
  }

  public decideShowcase(body: EHubShowcaseDecisionRequest): Promise<EHubShowcaseReview> {
    return this.call<EHubShowcaseReview>('POST', '/api/ehub/grow/showcases', { body });
  }

  public exportSellerData(): Promise<EHubSellerExport> {
    return this.call<EHubSellerExport>('GET', '/api/ehub/seller/export', {}, 'You can download another export a few minutes after the last one.');
  }

  /** Writes one export file to a private temporary folder and opens the share sheet (lib/utils/projectTemporaryShare). */
  public async shareExportFile(fileName: string, contents: string, kind: 'json' | 'csv', canShare: () => boolean = () => true): Promise<TemporaryShareOutcome> {
    return await shareTemporaryFile(DEVICE_FILES, {
      cacheDirectory: FileSystem.cacheDirectory, directoryId: await contentDraftService.newId(), fileName, contents, dialogTitle: `Share ${fileName}`, canShare,
      deferCleanup: Platform.OS === 'android',
      ...(kind === 'csv' ? { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' } : { mimeType: 'application/json', UTI: 'public.json' }),
    }, shareCleanup);
  }

  /** The shared eHub request, with this feature's own wording for a rate limit (EHubService words 429 for enquiries). */
  private async call<TData>(method: EHubMethod, path: string, options: { query?: string; body?: object } = {}, rateLimited = 'You have made many changes recently. Please try again in an hour.'): Promise<TData> {
    try {
      return await eHubService.request<TData>(method, path, options);
    } catch (error: unknown) {
      if (error instanceof EHubError && error.status === 429) throw new EHubError(rateLimited, 429);
      throw error;
    }
  }
}

export const eHubGrowService = EHubGrowService.getInstance();
