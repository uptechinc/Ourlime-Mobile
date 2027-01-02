import { cacheDirectory, EncodingType, writeAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type Svg from 'react-native-svg';

/** Large enough to print on a poster. */
const PICTURE_SIZE = 1024;
const DRAW_TIMEOUT_MS = 10_000;

const drawPicture = (svg: Svg): Promise<string> => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('The code could not be drawn.')), DRAW_TIMEOUT_MS);
  svg.toDataURL((base64: string) => { clearTimeout(timer); resolve(base64); }, { width: PICTURE_SIZE, height: PICTURE_SIZE });
});

/** Opens the phone's share sheet with the code as a picture, to save or print. */
export async function shareQrCode(svg: Svg): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  // Some phones break the text into lines or put "data:image/png;base64," in front.
  const picture = (await drawPicture(svg)).replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!picture) throw new Error('The code could not be drawn.');
  const target = `${cacheDirectory ?? ''}invite-qr-code.png`;
  await writeAsStringAsync(target, picture, { encoding: EncodingType.Base64 });
  await Sharing.shareAsync(target, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: 'QR code' });
}
