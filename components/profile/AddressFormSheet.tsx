import { useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import ProfileFormSheet, { FormField, FormLabel } from '@/components/profile/ProfileFormSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ADDRESS_LABELS, cleanPostalCode, cleanZipCode, findAddressProblem, type ProfileAddress, type ProfileAddressInput } from '@/lib/helpers/profileAddress';

type AddressFormSheetProps = {
  visible: boolean;
  /** The address being changed, or null for a new one. */
  address: ProfileAddress | null;
  onClose: () => void;
  /** Throws when the address cannot be saved. */
  onSubmit: (values: ProfileAddressInput) => Promise<void>;
};

const EMPTY_ADDRESS: ProfileAddressInput = { street: '', city: '', postalCode: '', zipCode: '', labels: ['home'] };

/** Adds or edits one of the member's own addresses. */
export default function AddressFormSheet({ visible, address, onClose, onSubmit }: AddressFormSheetProps) {
  const { colors } = useAppTheme();
  const [values, setValues] = useState<ProfileAddressInput>(EMPTY_ADDRESS);

  useEffect(() => {
    if (!visible) return;
    setValues(address ? { street: address.street, city: address.city, postalCode: address.postalCode, zipCode: address.zipCode, labels: address.labels } : EMPTY_ADDRESS);
  }, [address, visible]);

  const change = (changes: Partial<ProfileAddressInput>): void => setValues((current) => ({ ...current, ...changes }));
  const toggleLabel = (label: string): void => setValues((current) => ({ ...current, labels: current.labels.includes(label) ? current.labels.filter((item) => item !== label) : [...current.labels, label] }));

  return (
    <ProfileFormSheet
      visible={visible}
      title={address ? 'Edit Address' : 'Add Address'}
      submitLabel={address ? 'Save Changes' : 'Add Address'}
      validate={() => findAddressProblem(values)}
      onSubmit={() => onSubmit(values)}
      failureMessage="The address could not be saved. Please try again."
      onClose={onClose}
    >
      <FormField label="Street address" value={values.street} onChangeText={(street) => change({ street })} maxLength={200} autoComplete="street-address" textContentType="fullStreetAddress" />
      <FormField label="City" value={values.city} onChangeText={(city) => change({ city })} maxLength={100} textContentType="addressCity" />
      <FormField label="Postal code (optional)" value={values.postalCode} onChangeText={(postalCode) => change({ postalCode: cleanPostalCode(postalCode) })} autoCapitalize="characters" autoComplete="postal-code" textContentType="postalCode" />
      <FormField label="ZIP code (optional)" value={values.zipCode} onChangeText={(zipCode) => change({ zipCode: cleanZipCode(zipCode) })} keyboardType="number-pad" />
      <View>
        <FormLabel>Use as</FormLabel>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {ADDRESS_LABELS.map(({ value, label }) => {
            const isSelected = values.labels.includes(value);
            return (
              <TouchableOpacity key={value} onPress={() => toggleLabel(value)} accessibilityRole="checkbox" accessibilityState={{ checked: isSelected }} accessibilityLabel={label} style={{ minHeight: 40, paddingHorizontal: 16, borderRadius: 20, justifyContent: 'center', borderWidth: 1, borderColor: isSelected ? colors.accent : colors.border, backgroundColor: isSelected ? colors.selectedControl : colors.control }}>
                <Text style={{ color: isSelected ? colors.selectedText : colors.secondaryText, fontWeight: '700', fontSize: 13 }}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </ProfileFormSheet>
  );
}
