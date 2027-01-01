import { useCallback, useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Image,
  findNodeHandle,
} from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import Icon from 'react-native-vector-icons/Feather';
import * as ImagePicker from 'expo-image-picker';
import { AuthService, type UserProfile } from '@/lib/services/AuthService';
import { profileResourceService } from '@/lib/services/ProfileResourceService';
import { feedResourceService } from '@/lib/services/FeedResourceService';
import { ProfileMediaService } from '@/lib/services/ProfileMediaService';
import CoverPhotosEditor from './CoverPhotosEditor';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { SafeAreaView } from 'react-native-safe-area-context';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';

const authService = AuthService.getInstance();
const profileMediaService = ProfileMediaService.getInstance();

type EditProfileModalProps = {
  visible: boolean;
  profile: UserProfile;
  onClose: () => void;
  onProfileUpdated: () => void;
};

type ProfileField = 'firstName' | 'lastName' | 'userName' | 'bio' | 'location';
type ProfileFieldOffsets = Partial<{
  firstName: number;
  lastName: number;
  userName: number;
  bio: number;
  location: number;
}>;
type ProfileFieldInputs = Partial<{
  firstName: TextInput;
  lastName: TextInput;
  userName: TextInput;
  bio: TextInput;
  location: TextInput;
}>;

export default function EditProfileModal({
  visible,
  profile,
  onClose,
  onProfileUpdated,
}: EditProfileModalProps) {
  const { colors } = useAppTheme();
  const [firstName, setFirstName] = useState(profile.firstName || '');
  const [lastName, setLastName] = useState(profile.lastName || '');
  const [userName, setUserName] = useState(profile.userName || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [location, setLocation] = useState(profile.location || '');
  const [profilePicture, setProfilePicture] = useState(profile.profilePicture || '');
  const [saving, setSaving] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  const fieldOffsetsRef = useRef<ProfileFieldOffsets>({});
  const fieldInputsRef = useRef<ProfileFieldInputs>({});
  const focusedFieldRef = useRef<ProfileField | null>(null);

  useEffect(() => {
    setFirstName(profile.firstName || '');
    setLastName(profile.lastName || '');
    setUserName(profile.userName || '');
    setBio(profile.bio || '');
    setLocation(profile.location || '');
    setProfilePicture(profile.profilePicture || '');
  }, [profile]);

  const handlePickImage = async (type: 'avatar') => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setErrorMessage('Photo access is required to update your profile images. You can enable it in device settings.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: true,
        aspect: type === 'avatar' ? [1, 1] : [16, 9],
      });
      if (!result.canceled && result.assets[0]?.uri) {
        setProfilePicture(result.assets[0].uri);
      }
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'The photo picker could not be opened.');
    }
  };

  const handleSave = async () => {
    if (!profile.uid) return;
    setSaving(true);
    try {
      let finalAvatar = profilePicture;

      if (profilePicture && !/^https?:/i.test(profilePicture)) {
        finalAvatar = (await profileMediaService.uploadAndAssign(profile.uid, profilePicture, 'avatar')).imageUrl;
      }

      // Usernames keep their exact spelling ("Ron" and "ron" are different names).
      const savedUserName = await authService.updateUserProfile(profile.uid, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        ...(userName.trim() === (profile.userName || '').trim() ? {} : { userName }),
        bio: bio.trim(),
        location: location.trim(),
        profilePicture: finalAvatar || null,
      });

      const immediateUpdates = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        userName: savedUserName,
        bio: bio.trim(),
        location: location.trim(),
        profilePicture: finalAvatar || null,
      };
      await Promise.all([
        profileResourceService.patchOwnProfile(profile.uid, immediateUpdates),
        feedResourceService.patchAuthor(profile.uid, {
          firstName: immediateUpdates.firstName,
          lastName: immediateUpdates.lastName,
          userName: immediateUpdates.userName,
          profilePicture: immediateUpdates.profilePicture,
        }),
      ]);

      setShowSuccessModal(true);
    } catch (error: unknown) {
      console.error('[EditProfileModal] Save error:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Failed to update profile. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleSuccessClose = () => {
    setShowSuccessModal(false);
    onProfileUpdated();
    onClose();
  };

  const handleFieldLayout = (field: ProfileField, offset: number): void => {
    fieldOffsetsRef.current[field] = offset;
  };

  const scrollFocusedFieldIntoView = useCallback((field: ProfileField): void => {
    const offset = fieldOffsetsRef.current[field];
    const inputHandle = findNodeHandle(fieldInputsRef.current[field] ?? null);

    if (inputHandle !== null) {
      scrollViewRef.current?.scrollResponderScrollNativeHandleToKeyboard(inputHandle, 32, true);
    }

    setTimeout(() => {
      if (field === 'location') {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      } else if (inputHandle === null && offset !== undefined) {
        scrollViewRef.current?.scrollTo({ y: Math.max(0, offset - 20), animated: true });
      } else if (inputHandle === null) {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }
    }, 120);
  }, []);

  const handleFieldFocus = (field: ProfileField): void => {
    focusedFieldRef.current = field;
    setTimeout(() => {
      scrollFocusedFieldIntoView(field);
    }, 350);
  };

  useEffect(() => {
    const keyboardSubscription = Keyboard.addListener('keyboardDidShow', () => {
      const focusedField = focusedFieldRef.current;
      if (!focusedField) return;
      setTimeout(() => scrollFocusedFieldIntoView(focusedField), 350);
    });
    const keyboardHideSubscription = Keyboard.addListener('keyboardDidHide', () => {
      focusedFieldRef.current = null;
    });
    return () => {
      keyboardSubscription.remove();
      keyboardHideSubscription.remove();
    };
  }, [scrollFocusedFieldIntoView]);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent statusBarTranslucent navigationBarTranslucent presentationStyle="overFullScreen" animationType="none" onRequestClose={onClose}>
      <SwipeDismissSurface
        visible={visible}
        onDismiss={onClose}
        handleColor={colors.mutedText}
        disabled={saving}
        accessibilityLabel="Swipe down to close profile editor"
        style={[styles.container, { backgroundColor: colors.canvas }]}
      >
        <SafeAreaView /* discipline-exempt safe-area-edges: the swipe surface applies the top inset */ edges={['left', 'right']} style={[styles.safeArea, { backgroundColor: colors.canvas }]}>
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
            <TouchableOpacity onPress={onClose} disabled={saving} style={styles.closeBtn}>
              <Icon name="x" size={22} color={colors.icon} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>Edit Profile</Text>
            <TouchableOpacity onPress={handleSave} disabled={saving} style={[styles.saveBtn, { backgroundColor: saving ? colors.disabled : colors.accent }]}>
              {saving ? <ActivityIndicator size="small" color={colors.disabledText} /> : <Text style={[styles.saveText, { color: colors.onAccent }]}>Save</Text>}
            </TouchableOpacity>
          </View>

          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={styles.body}
            keyboardVerticalOffset={0}
          >
          <ScrollView
            cssInterop={false}
            ref={(node) => {
              scrollViewRef.current = node;
            }}
            style={styles.body}
            contentContainerStyle={{ padding: 20, paddingBottom: 40, gap: 16 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          >
            {/* Cover photos: a set of up to 10, saved as each one changes */}
            <CoverPhotosEditor userId={profile.uid} />

            {/* Profile Avatar Picker */}
            <View style={styles.avatarSection}>
              <Text style={[styles.label, { color: colors.secondaryText }]}>Profile Avatar</Text>
              <TouchableOpacity onPress={() => handlePickImage('avatar')} style={[styles.avatarFrame, { backgroundColor: colors.control, borderColor: colors.border }]}>
                {profilePicture ? (
                  <Image source={{ uri: profilePicture }} style={styles.avatarPreview} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Icon name="user" size={32} color={colors.mutedText} />
                  </View>
                )}
                <View style={[styles.cameraBadgeAvatar, { backgroundColor: colors.accent, borderColor: colors.surface }]}>
                  <Icon name="camera" size={12} color={colors.onAccent} />
                </View>
              </TouchableOpacity>
            </View>

            {/* First Name */}
            <View onLayout={(event) => handleFieldLayout('firstName', event.nativeEvent.layout.y)}>
              <Text style={[styles.label, { color: colors.secondaryText }]}>First Name</Text>
              <TextInput
                ref={(input) => { fieldInputsRef.current.firstName = input ?? undefined; }}
                style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
                value={firstName}
                onChangeText={setFirstName}
                placeholder="First name"
                placeholderTextColor={colors.mutedText}
                onFocus={() => handleFieldFocus('firstName')}
              />
            </View>

            {/* Last Name */}
            <View onLayout={(event) => handleFieldLayout('lastName', event.nativeEvent.layout.y)}>
              <Text style={[styles.label, { color: colors.secondaryText }]}>Last Name</Text>
              <TextInput
                ref={(input) => { fieldInputsRef.current.lastName = input ?? undefined; }}
                style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
                value={lastName}
                onChangeText={setLastName}
                placeholder="Last name"
                placeholderTextColor={colors.mutedText}
                onFocus={() => handleFieldFocus('lastName')}
              />
            </View>

            {/* Username */}
            <View onLayout={(event) => handleFieldLayout('userName', event.nativeEvent.layout.y)}>
              <Text style={[styles.label, { color: colors.secondaryText }]}>Username</Text>
              <TextInput
                ref={(input) => { fieldInputsRef.current.userName = input ?? undefined; }}
                style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
                value={userName}
                onChangeText={setUserName}
                placeholder="Username"
                placeholderTextColor={colors.mutedText}
                autoCapitalize="none"
                onFocus={() => handleFieldFocus('userName')}
              />
            </View>

            {/* Bio */}
            <View onLayout={(event) => handleFieldLayout('bio', event.nativeEvent.layout.y)}>
              <Text style={[styles.label, { color: colors.secondaryText }]}>Bio</Text>
              <TextInput
                ref={(input) => { fieldInputsRef.current.bio = input ?? undefined; }}
                style={[styles.input, { height: 80, textAlignVertical: 'top', backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
                value={bio}
                onChangeText={setBio}
                placeholder="Tell others about yourself..."
                placeholderTextColor={colors.mutedText}
                multiline
                onFocus={() => handleFieldFocus('bio')}
              />
            </View>

            {/* Location */}
            <View onLayout={(event) => handleFieldLayout('location', event.nativeEvent.layout.y)}>
              <Text style={[styles.label, { color: colors.secondaryText }]}>Location</Text>
              <TextInput
                ref={(input) => { fieldInputsRef.current.location = input ?? undefined; }}
                style={[styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }]}
                value={location}
                onChangeText={setLocation}
                placeholder="e.g. San Francisco, CA"
                placeholderTextColor={colors.mutedText}
                onFocus={() => handleFieldFocus('location')}
              />
            </View>
          </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SwipeDismissSurface>

      <CustomModal
        visible={showSuccessModal}
        type="success"
        title="Profile updated!"
        message="Your profile information and images were saved successfully."
        confirmText="Great!"
        onClose={handleSuccessClose}
      />
      <CustomModal visible={Boolean(errorMessage)} type="error" title="Profile not updated" message={errorMessage ?? ''} onClose={() => setErrorMessage(null)} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  closeBtn: {
    padding: 4,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0f172a',
  },
  saveBtn: {
    backgroundColor: '#10b981',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  saveText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  body: {
    flex: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0f172a',
  },
  avatarSection: {
    alignItems: 'flex-start',
  },
  avatarFrame: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#f1f5f9',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  avatarPreview: {
    width: '100%',
    height: '100%',
    borderRadius: 36,
  },
  avatarPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBadgeAvatar: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: '#10b981',
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  /* Modern Success Modal Styles */
  successOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  successCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#ffffff',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 10,
  },
  successIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#10b981',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    shadowColor: '#10b981',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 6,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: 8,
  },
  successMessage: {
    fontSize: 13,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  successBtn: {
    width: '100%',
    backgroundColor: '#10b981',
    paddingVertical: 12,
    borderRadius: 16,
    alignItems: 'center',
  },
  successBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
});
