import { toast } from 'sonner-native';
import { chatFileShareService } from '@/lib/services/ChatFileShareService';

/** Opens the phone's share sheet with the file, which has "Save image" or "Save to Files". */
export async function saveChatFile({ url, fileName, fileType }: { url: string; fileName: string; fileType: string }): Promise<void> {
    try {
        await chatFileShareService.share(url, fileName, fileType);
    } catch (error: unknown) {
        console.error('[saveChatFile] Error:', error);
        toast.error(/^video\//i.test(fileType) ? 'The video could not be saved.' : 'The photo could not be saved.');
    }
}
