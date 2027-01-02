import { Platform } from 'react-native';

/** How long an iPhone needs to take a closing Modal off the screen. */
export const MODAL_CLOSE_MS = Platform.OS === 'ios' ? 400 : 0;

/**
 * Runs `action` once the Modal that was just closed is off the screen. Use it for every sheet button that closes its
 * sheet and then opens something: another Modal, the photo library, the camera, a file or the share sheet. An iPhone
 * attaches those to the closing Modal, so they would vanish with it and nothing would seem to happen.
 */
export function afterModalClose(action: () => void): void {
  if (MODAL_CLOSE_MS === 0) action();
  else setTimeout(action, MODAL_CLOSE_MS);
}
