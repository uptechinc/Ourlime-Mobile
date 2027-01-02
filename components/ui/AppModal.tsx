import { Modal, type ModalProps } from 'react-native';
import { useModalTurn } from '@/lib/hooks/useModalTurn';

/**
 * React Native's Modal, except that it waits for a Modal that is just closing. Use it instead of React Native's own: on
 * an iPhone one that opens while another leaves the screen never appears. For a picker, the camera or the share sheet
 * after a Modal, use afterModalClose.
 */
export default function AppModal({ visible = true, ...modalProps }: ModalProps) {
  const isTurn = useModalTurn(visible, Boolean(modalProps.animationType && modalProps.animationType !== 'none'));
  return <Modal {...modalProps} visible={isTurn} />;
}
