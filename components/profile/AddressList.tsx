import { useCallback, useEffect, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { toast } from 'sonner-native';
import AddressFormSheet from '@/components/profile/AddressFormSheet';
import CustomModal from '@/components/ui/CustomModal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ADDRESS_LABELS, type ProfileAddress, type ProfileAddressInput } from '@/lib/helpers/profileAddress';
import { profileAddressService } from '@/lib/services/ProfileAddressService';

type AddressListProps = {
  userId: string;
  /** The form for a new address, opened by the button on the card around this list. */
  isAdding: boolean;
  onAddingChange: (isAdding: boolean) => void;
};

const labelText = (value: string): string => ADDRESS_LABELS.find((option) => option.value === value)?.label ?? value;

/** The member's own addresses, with editing and removing. Shown on their own profile only. */
export default function AddressList({ userId, isAdding, onAddingChange }: AddressListProps) {
  const { colors } = useAppTheme();
  const [addresses, setAddresses] = useState<ProfileAddress[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [editing, setEditing] = useState<ProfileAddress | null>(null);
  const [removing, setRemoving] = useState<ProfileAddress | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    setHasFailed(false);
    try {
      setAddresses(await profileAddressService.list(userId));
    } catch (error: unknown) {
      console.error('[AddressList.load] Error:', error);
      setHasFailed(true);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (values: ProfileAddressInput): Promise<void> => {
    try {
      if (editing) await profileAddressService.update(editing, values);
      else if (!(await profileAddressService.add(userId, values))) toast.error('Address added. Edit it to choose what it is used as.');
    } catch (error: unknown) {
      // Part of it can be saved already; the list shows what is there.
      void load();
      throw error;
    }
    await load();
  };

  const handleRemove = async (): Promise<void> => {
    if (!removing || isDeleting) return;
    setIsDeleting(true);
    try {
      await profileAddressService.remove(removing.id);
      setAddresses((current) => current?.filter((address) => address.id !== removing.id) ?? null);
    } catch (error: unknown) {
      console.error('[AddressList.handleRemove] Error:', error);
      toast.error('The address could not be removed. Please try again.');
    } finally {
      setRemoving(null);
      setIsDeleting(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <Text style={{ color: colors.mutedText, fontSize: 12 }}>Only you can see your addresses.</Text>
      {addresses === null && !hasFailed ? <View accessibilityLabel="Loading addresses"><Skeleton width="100%" height={52} borderRadius={12} /></View> : null}
      {hasFailed ? (
        <TouchableOpacity onPress={() => void load()} accessibilityRole="button" style={{ minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.control }}>
          <Text style={{ color: colors.secondaryText, fontSize: 13, fontWeight: '700' }}>Your addresses could not be loaded. Tap to retry.</Text>
        </TouchableOpacity>
      ) : null}
      {addresses?.length === 0 ? <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 19 }}>No addresses added yet.</Text> : null}
      {addresses?.map((address) => (
        <View key={address.id} style={{ flexDirection: 'row', gap: 10, paddingVertical: 4 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>{address.street}</Text>
            <Text style={{ color: colors.secondaryText, fontSize: 13 }}>{[address.city, address.postalCode, address.zipCode].filter(Boolean).join(', ')}</Text>
            {address.labels.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {address.labels.map((label) => <Text key={label} style={{ color: colors.successText, backgroundColor: colors.successSurface, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, fontWeight: '700' }}>{labelText(label)}</Text>)}
              </View>
            ) : null}
          </View>
          <TouchableOpacity onPress={() => setEditing(address)} accessibilityRole="button" accessibilityLabel={`Edit ${address.street}`} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="create-outline" size={18} color={colors.icon} /></TouchableOpacity>
          <TouchableOpacity onPress={() => setRemoving(address)} accessibilityRole="button" accessibilityLabel={`Remove ${address.street}`} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="trash-outline" size={18} color={colors.destructive} /></TouchableOpacity>
        </View>
      ))}
      <AddressFormSheet visible={isAdding || editing !== null} address={editing} onClose={() => { setEditing(null); onAddingChange(false); }} onSubmit={handleSubmit} />
      <CustomModal
        visible={removing !== null}
        type="danger"
        title="Remove this address?"
        message={removing ? `"${removing.street}" will be removed from your profile.` : ''}
        confirmText="Remove"
        cancelText="Cancel"
        isLoading={isDeleting}
        onConfirm={() => void handleRemove()}
        onClose={() => { if (!isDeleting) setRemoving(null); }}
      />
    </View>
  );
}
