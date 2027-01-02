import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Globe, Lock, Users } from 'lucide-react-native';
import ProfileFormSheet, { FormField, FormLabel } from '@/components/profile/ProfileFormSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { GALLERY_PRIVACY_LABELS } from '@/lib/helpers/galleryItems';
import type { GalleryAlbumInput, GalleryAlbumPrivacy } from '@/lib/types/profileGallery';

type GalleryAlbumFormSheetProps = {
  visible: boolean;
  /** The album being changed, or null for a new one. */
  initialValues: GalleryAlbumInput | null;
  onClose: () => void;
  /** Throws when the album cannot be saved. */
  onSubmit: (values: GalleryAlbumInput) => Promise<void>;
};

const EMPTY_ALBUM: GalleryAlbumInput = { name: '', description: '', privacy: 'public' };
const PRIVACY_OPTIONS: { value: GalleryAlbumPrivacy; Icon: typeof Globe }[] = [
  { value: 'public', Icon: Globe },
  { value: 'friends', Icon: Users },
  { value: 'private', Icon: Lock },
];

/** Creates or edits an album: its name, description and who can see it. */
export default function GalleryAlbumFormSheet({ visible, initialValues, onClose, onSubmit }: GalleryAlbumFormSheetProps) {
  const { colors } = useAppTheme();
  const [values, setValues] = useState<GalleryAlbumInput>(EMPTY_ALBUM);

  useEffect(() => {
    if (visible) setValues(initialValues ?? EMPTY_ALBUM);
    // Only when the sheet opens: a reload behind it must not replace what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <ProfileFormSheet
      visible={visible}
      title={initialValues ? 'Edit Album' : 'Create New Album'}
      submitLabel={initialValues ? 'Save Changes' : 'Create Album'}
      validate={() => (values.name.trim() ? '' : 'Give the album a name.')}
      onSubmit={() => onSubmit({ ...values, name: values.name.trim(), description: values.description.trim() })}
      failureMessage="The album could not be saved. Please try again."
      onClose={onClose}
    >
      <FormField label="Album name" value={values.name} onChangeText={(name) => setValues((current) => ({ ...current, name }))} maxLength={80} placeholder="e.g. Carnival 2026" />
      <FormField label="Description (optional)" value={values.description} onChangeText={(description) => setValues((current) => ({ ...current, description }))} maxLength={500} placeholder="What is this album about?" multiline style={{ minHeight: 90, textAlignVertical: 'top' }} />
      <View>
        <FormLabel>Who can see it</FormLabel>
        <View style={{ gap: 8 }}>
          {PRIVACY_OPTIONS.map(({ value, Icon }) => {
            const isSelected = values.privacy === value;
            return (
              <TouchableOpacity key={value} onPress={() => setValues((current) => ({ ...current, privacy: value }))} accessibilityRole="radio" accessibilityState={{ checked: isSelected }} accessibilityLabel={GALLERY_PRIVACY_LABELS[value]} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: isSelected ? colors.accent : colors.border, backgroundColor: isSelected ? colors.selectedControl : colors.surface }}>
                <Icon size={18} color={isSelected ? colors.selectedText : colors.icon} />
                <Text style={{ color: isSelected ? colors.selectedText : colors.text, fontWeight: '700' }}>{GALLERY_PRIVACY_LABELS[value]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </ProfileFormSheet>
  );
}
