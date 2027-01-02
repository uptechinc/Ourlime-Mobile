import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TouchableOpacity, View } from 'react-native';
import Modal from '@/components/ui/AppModal';
import DateTimePickerSheet from '@/components/ui/DateTimePickerSheet';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CalendarDays, ShieldCheck } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { auth, db } from '@/lib/firebaseConfig';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { isTooYoungForRegular, REGULAR_MINIMUM_AGE } from '@/lib/helpers/accountMode';
import { dateOfBirthService, type RegistrationAccountType } from '@/lib/services/DateOfBirthService';
import { birthDatePromptService } from '@/lib/services/BirthDatePromptService';
import { privateProfileService } from '@/lib/services/PrivateProfileService';
import { DIALOG_COLUMN } from '@/lib/helpers/responsiveLayout';

type PromptState = { uid: string; accountType: RegistrationAccountType; isForRegular?: boolean } | null;

const readAccountType = (value: unknown): RegistrationAccountType => (value === 'student' || value === 'regular' ? value : '');

/**
 * Directive OL-ENG-01 POL-01 (fail closed): members who registered without a birth date have the under-18 limits
 * (buying and selling, feed polls, messages to people who aren't friends) until they add one. This asks once per app
 * launch; the rules let them save it once, after which it is locked like any other birth date.
 */
export default function BirthDatePromptModal() {
  const { colors, isDark } = useAppTheme();
  const [prompt, setPrompt] = useState<PromptState>(null);
  const [dismissed, setDismissed] = useState(false);
  const [value, setValue] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (user) => {
    setPrompt(null);
    if (!user) return;
    void (async () => {
      try {
        const profile = await getDoc(doc(db, 'users', user.uid));
        const data = profile.data();
        if (!data || data.registrationStatus !== 'complete') return;
        const own = await privateProfileService.getOwn(user.uid, data);
        if (!own.dateOfBirth) setPrompt({ uid: user.uid, accountType: readAccountType(data.accountType) });
      } catch (caught) {
        console.error('[BirthDatePromptModal] Error:', caught instanceof Error ? caught.message : 'Unable to check the birth date.');
      }
    })();
  }), []);

  // Switching to a Regular account asks for the birth date it needs, even after "Not now".
  useEffect(() => birthDatePromptService.subscribe(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setValue('');
    setError('');
    setDismissed(false);
    // Only a Student is asked this way; Regular accounts already have the mode that needs it.
    setPrompt({ uid, accountType: 'student', isForRegular: true });
  }), []);

  if (!prompt || dismissed) return null;

  const save = async (): Promise<void> => {
    const validation = dateOfBirthService.validate(value, prompt.accountType);
    if (!validation.valid) { setError(validation.message); return; }
    setSaving(true);
    try {
      await setDoc(privateProfileService.reference(prompt.uid), { dateOfBirth: value, updatedAt: serverTimestamp() }, { merge: true });
      setPrompt(null);
      if (prompt.isForRegular) {
        toast.success(`Date of birth saved. ${isTooYoungForRegular(value) ? `Regular is available when you turn ${REGULAR_MINIMUM_AGE}.` : 'You can switch to Regular now.'}`);
      }
    } catch (caught) {
      console.error('[BirthDatePromptModal.save] Error:', caught instanceof Error ? caught.message : 'Unable to save.');
      setError('We couldn\'t save your date of birth. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const selected = dateOfBirthService.parse(value);
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => setDismissed(true)}>
      <View style={{ flex: 1, justifyContent: 'center', padding: 22, backgroundColor: 'rgba(2, 6, 23, 0.7)' }}>
        <View style={{ ...DIALOG_COLUMN, borderRadius: 20, padding: 20, gap: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : '#d1fae5' }}>
            <ShieldCheck size={24} color={colors.accent} />
          </View>
          <Text style={{ color: colors.text, fontSize: 19, fontWeight: '800' }}>Add your date of birth</Text>
          <Text style={{ color: colors.mutedText, fontSize: 14, lineHeight: 20 }}>
            {prompt.isForRegular ? 'You need a date of birth on your account to switch to Regular. ' : ''}
            Ourlime checks everyone&apos;s age to keep younger members safe. Until you add your date of birth, buying and selling, polls and messages to people who aren&apos;t your friends stay switched off.
          </Text>
          <Pressable
            onPress={() => setPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Date of birth: ${selected ? selected.toLocaleDateString() : 'not set'}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: error ? '#ef4444' : colors.border, backgroundColor: colors.input }}
          >
            <CalendarDays size={18} color={colors.accent} />
            <Text style={{ flex: 1, color: selected ? colors.text : colors.mutedText, fontWeight: selected ? '700' : '500' }}>
              {selected ? selected.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : 'Select your date of birth'}
            </Text>
          </Pressable>
          {error ? <Text style={{ color: '#ef4444', fontSize: 13 }}>{error}</Text> : null}
          <Text style={{ color: colors.mutedText, fontSize: 12 }}>Only you and Ourlime staff can see it, and it can&apos;t be changed after you save it.</Text>
          {pickerOpen ? (
            <DateTimePickerSheet
              visible
              title="Date of birth"
              mode="date"
              value={selected ?? new Date(2000, 0, 1)}
              maximumDate={new Date()}
              minimumDate={new Date(new Date().getFullYear() - 120, 0, 1)}
              onConfirm={(date) => { setPickerOpen(false); setValue(dateOfBirthService.formatIso(date)); setError(''); }}
              onClose={() => setPickerOpen(false)}
            />
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TouchableOpacity onPress={() => setDismissed(true)} disabled={saving} style={{ flex: 1, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.control }}>
              <Text style={{ color: colors.text, fontWeight: '700' }}>Not now</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => void save()} disabled={saving || !value} style={{ flex: 1, minHeight: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, opacity: !value ? 0.5 : 1 }}>
              {saving ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontWeight: '800' }}>Save</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
