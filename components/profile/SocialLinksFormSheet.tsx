import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import ProfileFormSheet, { FormField } from '@/components/profile/ProfileFormSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { MAX_SOCIAL_LINK_LENGTH, SOCIAL_PLATFORMS, type SocialLinks } from '@/lib/services/ProfileAboutService';

type SocialLinksFormSheetProps = {
  visible: boolean;
  socialLinks: SocialLinks;
  onClose: () => void;
  /** Throws when the links cannot be saved. */
  onSubmit: (socialLinks: SocialLinks) => Promise<void>;
};

/** Adds, changes and removes the member's social links; an empty field removes that link. */
export default function SocialLinksFormSheet({ visible, socialLinks, onClose, onSubmit }: SocialLinksFormSheetProps) {
  const { colors } = useAppTheme();
  const [values, setValues] = useState<SocialLinks>({});

  useEffect(() => {
    if (visible) setValues(socialLinks);
  }, [socialLinks, visible]);

  const findProblem = (): string => {
    const tooLong = SOCIAL_PLATFORMS.find(({ key }) => (values[key]?.trim().length ?? 0) > MAX_SOCIAL_LINK_LENGTH);
    return tooLong ? `${tooLong.name}: use ${MAX_SOCIAL_LINK_LENGTH} characters or fewer.` : '';
  };

  return (
    <ProfileFormSheet visible={visible} title="Social Links" submitLabel="Save Changes" validate={findProblem} onSubmit={() => onSubmit(values)} failureMessage="Your social links could not be saved. Please try again." onClose={onClose}>
      <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 19 }}>Enter a handle or paste the full profile URL. Leave a field empty to remove that link.</Text>
      {SOCIAL_PLATFORMS.map(({ key, name }) => (
        <FormField key={key} label={name} value={values[key] ?? ''} onChangeText={(value) => setValues((current) => ({ ...current, [key]: value }))} placeholder="Handle or link" autoCapitalize="none" autoCorrect={false} />
      ))}
    </ProfileFormSheet>
  );
}
