import { cacheDirectory, writeAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/** Gives a text made on this phone (an exported chat, a calendar event) to another app through the system's share sheet. */
export class TextFileShareService {
  private static instance: TextFileShareService;

  private constructor() {}

  public static getInstance(): TextFileShareService {
    if (!TextFileShareService.instance) TextFileShareService.instance = new TextFileShareService();
    return TextFileShareService.instance;
  }

  public async share(fileName: string, text: string, mimeType: string): Promise<void> {
    if (!cacheDirectory || !(await Sharing.isAvailableAsync())) throw new Error('Files cannot be shared on this device.');
    const target = `${cacheDirectory}${fileName.replace(/[^\w.\- ]+/g, '_')}`;
    await writeAsStringAsync(target, text);
    await Sharing.shareAsync(target, { mimeType, dialogTitle: fileName });
  }
}

export const textFileShareService = TextFileShareService.getInstance();
