import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

/** Buttons and colours that calls between two people and group calls share. */

type RoundButtonTone = 'default' | 'active' | 'danger' | 'accept';

type RoundButtonProps = {
  icon: keyof typeof Ionicons.glyphMap;
  accessibilityLabel: string;
  onPress: () => void;
  tone?: RoundButtonTone;
  size?: number;
  label?: string;
  isHangUp?: boolean;
  isDisabled?: boolean;
};

type CallDurationProps = { connectedAt: number };

// WhatsApp-style dark call palette.
export const CALL_PANEL = 'rgba(17,27,33,0.94)';
export const CALL_SUBTLE_TEXT = '#d1d7db';
export const TEXT_SHADOW = { textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 } as const;

const TONE_STYLES: Record<RoundButtonTone, { background: string; icon: string }> = {
  default: { background: 'rgba(255,255,255,0.14)', icon: '#ffffff' },
  active: { background: '#ffffff', icon: '#111b21' },
  danger: { background: '#ea0038', icon: '#ffffff' },
  accept: { background: '#10b981', icon: '#ffffff' },
};

/** Running m:ss (h:mm:ss after an hour) since the call connected. */
export function CallDuration({ connectedAt }: CallDurationProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);
  const totalSeconds = Math.max(0, Math.floor((now - connectedAt) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  const label = hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
  return <Text style={[{ color: CALL_SUBTLE_TEXT, fontSize: 15, fontWeight: '500', fontVariant: ['tabular-nums'], textAlign: 'center' }, TEXT_SHADOW]}>{label}</Text>;
}

export function RoundButton({ icon, accessibilityLabel, onPress, tone = 'default', size = 56, label, isHangUp = false, isDisabled = false }: RoundButtonProps) {
  const colors = TONE_STYLES[tone];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={isDisabled ? { disabled: true } : undefined} disabled={isDisabled} onPress={onPress} style={{ alignItems: 'center', gap: 8, opacity: isDisabled ? 0.5 : 1 }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={Math.round(size * 0.44)} color={colors.icon} style={isHangUp ? { transform: [{ rotate: '135deg' }] } : undefined} />
      </View>
      {label ? <Text style={{ color: '#ffffff', fontSize: 14, fontWeight: '500' }}>{label}</Text> : null}
    </Pressable>
  );
}
