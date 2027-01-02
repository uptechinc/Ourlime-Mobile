import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { communityFormCsv, communityFormCsvName } from '@/lib/helpers/communityFormCsv';
import { communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import { contentDraftService } from '@/lib/services/ContentDraftService';
import type { CommunityForm, CommunityFormResponse } from '@/lib/types/communityWorkspace';
import { shareTemporaryFile, TemporaryShareCleanup, type TemporaryShareFiles, type TemporaryShareOutcome } from '@/lib/utils/projectTemporaryShare';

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

/** Shares every response to a Community form as a CSV file. The server decides who may read them (form.viewResponses). */
export class CommunityFormExportService {
  private static instance: CommunityFormExportService;

  private constructor() {}

  public static getInstance(): CommunityFormExportService {
    if (!CommunityFormExportService.instance) CommunityFormExportService.instance = new CommunityFormExportService();
    return CommunityFormExportService.instance;
  }

  public async shareResponses(communityId: string, form: CommunityForm): Promise<TemporaryShareOutcome> {
    const responses = await this.readAll(communityId, form.id);
    const fileName = communityFormCsvName(form.title);
    return await shareTemporaryFile(DEVICE_FILES, {
      cacheDirectory: FileSystem.cacheDirectory, directoryId: await contentDraftService.newId(), fileName, dialogTitle: `Share ${fileName}`,
      // The mark at the start makes Excel read accents and emoji correctly.
      contents: `\uFEFF${communityFormCsv(form, responses)}`,
      mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', canShare: () => true, deferCleanup: Platform.OS === 'android',
    }, shareCleanup);
  }

  /** The screen shows a page at a time; the file holds them all. */
  private async readAll(communityId: string, formId: string): Promise<CommunityFormResponse[]> {
    const byUser = new Map<string, CommunityFormResponse>();
    let cursor: string | null = null;
    do {
      const page: { items: CommunityFormResponse[]; nextCursor: string | null } = await communityWorkspaceService.call({ action: 'listResponses', communityId, formId, cursor });
      page.items.forEach((response) => byUser.set(response.userId, response));
      if (page.nextCursor === cursor) break;
      cursor = page.nextCursor;
    } while (cursor);
    return [...byUser.values()];
  }
}

export const communityFormExportService = CommunityFormExportService.getInstance();
