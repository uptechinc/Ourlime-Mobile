import { type ModalProps } from 'react-native';
import Modal from '@/components/ui/AppModal';
import { SafeAreaProvider } from 'react-native-safe-area-context';

/**
 * React Native's Modal for content that uses SafeAreaView. A modal is its own native screen, so without a provider inside
 * it each SafeAreaView measures itself once, and one that slides in from below the screen measures no notch at all.
 */
export default function SafeAreaModal({ children, ...modalProps }: ModalProps) {
  return (
    <Modal {...modalProps}>
      <SafeAreaProvider>{children}</SafeAreaProvider>
    </Modal>
  );
}
