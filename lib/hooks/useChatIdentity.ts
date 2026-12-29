import { useState } from 'react';
import type { ImagePickerAsset } from 'expo-image-picker';
import { usePhotoPicker } from '@/lib/hooks/usePhotoPicker';
import { groupChatPeopleService } from '@/lib/services/GroupChatPeopleService';

type StartValues = { name: string; description: string; imageUrl: string };

type ChatIdentity = {
  name: string;
  setName: (name: string) => void;
  description: string;
  setDescription: (description: string) => void;
  /** The chosen photo on this phone, or the saved one. */
  photoUri: string;
  pickPhoto: () => Promise<void>;
  removePhoto: () => void;
  isChanged: boolean;
  /** The cleaned values, with a new photo uploaded first. A second call does not upload it again. */
  prepare: () => Promise<StartValues>;
};

const EMPTY: StartValues = { name: '', description: '', imageUrl: '' };

/** The photo, name and description being typed for a chat or Community. */
export function useChatIdentity(start: StartValues = EMPTY): ChatIdentity {
  const choosePhoto = usePhotoPicker();
  const [name, setName] = useState(start.name);
  const [description, setDescription] = useState(start.description);
  const [imageUrl, setImageUrl] = useState(start.imageUrl);
  const [photo, setPhoto] = useState<ImagePickerAsset | null>(null);

  return {
    name,
    setName,
    description,
    setDescription,
    photoUri: photo?.uri ?? imageUrl,
    pickPhoto: async () => {
      const chosen = await choosePhoto();
      if (chosen) setPhoto(chosen);
    },
    removePhoto: () => {
      setPhoto(null);
      setImageUrl('');
    },
    isChanged: name.trim() !== start.name || description.trim() !== start.description || photo !== null || imageUrl !== start.imageUrl,
    prepare: async () => {
      let savedUrl = imageUrl;
      if (photo) {
        savedUrl = await groupChatPeopleService.uploadPhoto(photo);
        setImageUrl(savedUrl);
        setPhoto(null);
      }
      return { name: name.trim(), description: description.trim(), imageUrl: savedUrl };
    },
  };
}
