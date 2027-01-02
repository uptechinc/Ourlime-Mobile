import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { toast } from 'sonner-native';
import QRLoginConfirmModal from '@/components/settings/QRLoginConfirmModal';
import { qrLoginService } from '@/lib/services/QRLoginService';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { QRLoginSession } from '@/lib/types/qrLogin';

type ScreenState =
  | { kind: 'checking' }
  | { kind: 'confirm'; session: QRLoginSession }
  | { kind: 'error'; message: string };

/**
 * Opened from a computer's QR sign-in code (https://ourlime.com/qr-login?session=…&code=…, or the ourlime:// link the
 * website opens): shows which computer wants to sign in, and approves or declines it.
 */
export default function QRLoginScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ session?: string; code?: string }>();
  const sessionId = typeof params.session === 'string' ? params.session : undefined;
  const shortCode = typeof params.code === 'string' ? params.code.toUpperCase() : undefined;
  const [state, setState] = useState<ScreenState>({ kind: 'checking' });

  useEffect(() => {
    if (!sessionId && !shortCode) {
      setState({ kind: 'error', message: 'This sign-in code is incomplete. Show a new code on the computer and scan it again.' });
      return;
    }
    let isActive = true;
    void qrLoginService.scanQR({ sessionId, shortCode }).then((result) => {
      if (!isActive) return;
      setState(result.success && result.session
        ? { kind: 'confirm', session: result.session }
        : { kind: 'error', message: result.error || 'This sign-in code has expired. Show a new code on the computer and scan it again.' });
    });
    return () => { isActive = false; };
  }, [sessionId, shortCode]);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16 }}>
        {state.kind === 'error' ? (
          <>
            <Ionicons name="alert-circle-outline" size={48} color={colors.mutedText} />
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text, textAlign: 'center' }}>Couldn&apos;t open this sign-in</Text>
            <Text style={{ fontSize: 14, color: colors.secondaryText, textAlign: 'center', lineHeight: 20 }}>{state.message}</Text>
            <TouchableOpacity onPress={leave} accessibilityRole="button" style={{ marginTop: 8, backgroundColor: '#10b981', borderRadius: 14, paddingHorizontal: 28, paddingVertical: 12 }}>
              <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 15 }}>Done</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator color="#10b981" />
            <Text style={{ fontSize: 14, color: colors.secondaryText }}>Checking the sign-in request…</Text>
          </>
        )}
      </View>
      <CopyrightFooter />
      <QRLoginConfirmModal
        visible={state.kind === 'confirm'}
        session={state.kind === 'confirm' ? state.session : null}
        onClose={leave}
        onSuccess={() => toast.success('Your computer is signed in')}
      />
    </SafeAreaView>
  );
}
