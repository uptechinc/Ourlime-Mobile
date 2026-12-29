import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Camera } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ChatIdentityFieldsProps = {
  photoUri: string;
  onPickPhoto: () => void;
  onRemovePhoto: () => void;
  name: string;
  onChangeName: (name: string) => void;
  nameLabel: string;
  description: string;
  onChangeDescription: (description: string) => void;
  descriptionLimit: number;
  isDisabled?: boolean;
};

const NAME_LIMIT = 80;

/** Photo, name and description, for a new chat, a new Community, and changing a chat. */
export default function ChatIdentityFields({ photoUri, onPickPhoto, onRemovePhoto, name, onChangeName, nameLabel, description, onChangeDescription, descriptionLimit, isDisabled = false }: ChatIdentityFieldsProps) {
  const { colors } = useAppTheme();
  const inputStyle = { color: colors.text, backgroundColor: colors.input, borderColor: colors.border };
  return (
    <View style={styles.fields}>
      <View style={styles.identity}>
        <Pressable accessibilityRole="button" accessibilityLabel={photoUri ? 'Change photo' : 'Add a photo'} disabled={isDisabled} onPress={onPickPhoto} style={[styles.photo, { backgroundColor: colors.control }]}>
          {photoUri ? <Image source={{ uri: photoUri }} style={styles.photoImage} /> : <Camera size={24} color={colors.icon} />}
        </Pressable>
        <TextInput
          value={name}
          onChangeText={onChangeName}
          editable={!isDisabled}
          placeholder={nameLabel}
          placeholderTextColor={colors.mutedText}
          accessibilityLabel={nameLabel}
          maxLength={NAME_LIMIT}
          style={[styles.input, styles.name, inputStyle]}
        />
      </View>
      {photoUri ? (
        <Pressable accessibilityRole="button" disabled={isDisabled} onPress={onRemovePhoto} style={styles.remove}>
          <Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>Remove photo</Text>
        </Pressable>
      ) : null}
      <TextInput
        value={description}
        onChangeText={onChangeDescription}
        editable={!isDisabled}
        placeholder="Description (optional)"
        placeholderTextColor={colors.mutedText}
        accessibilityLabel="Description, optional"
        multiline
        maxLength={descriptionLimit}
        textAlignVertical="top"
        style={[styles.input, styles.description, inputStyle]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photo: { width: 64, height: 64, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photoImage: { width: 64, height: 64 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
  name: { flex: 1, minHeight: 48 },
  description: { minHeight: 88, maxHeight: 160, paddingVertical: 12 },
  remove: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});
