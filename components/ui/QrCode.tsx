import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { makeQrCode } from '@/lib/utils/qrCode';

/** The empty edge scanners need, in squares. */
const EDGE = 4;

type QrCodeProps = { value: string; size: number; accessibilityLabel: string };

/** A QR code, always black on white so any camera reads it. Nothing when the text does not fit. */
export default function QrCode({ value, size, accessibilityLabel }: QrCodeProps) {
  const code = useMemo(() => makeQrCode(value), [value]);
  if (!code) return null;
  const path = code.map((line, row) => line.map((isDark, column) => (isDark ? `M${column + EDGE} ${row + EDGE}h1v1h-1z` : '')).join('')).join('');
  const width = code.length + EDGE * 2;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', backgroundColor: '#ffffff' }}>
      <Svg width={size} height={size} viewBox={`0 0 ${width} ${width}`}><Path d={path} fill="#000000" /></Svg>
    </View>
  );
}
