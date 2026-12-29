import { useCallback } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { toast } from 'sonner-native';

/** Opens the phone's photos for one square picture. Null when none was chosen. */
export function usePhotoPicker(): () => Promise<ImagePicker.ImagePickerAsset | null> {
  return useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      return result.canceled ? null : result.assets[0] ?? null;
    } catch (error: unknown) {
      console.error('[usePhotoPicker] Error:', error instanceof Error ? error.message : error);
      toast.error('Could not open your photos. Check that Ourlime may use them.');
      return null;
    }
  }, []);
}
