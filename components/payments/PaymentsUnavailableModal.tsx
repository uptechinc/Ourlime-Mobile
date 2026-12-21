import CustomModal from '@/components/ui/CustomModal';

/** Card and online payments stay off until a payment provider is approved and EXPO_PUBLIC_PAYMENTS_ENABLED is 'enabled'. */
export function arePaymentsEnabled(): boolean {
  return process.env.EXPO_PUBLIC_PAYMENTS_ENABLED === 'enabled';
}

type PaymentsUnavailableModalProps = {
  visible: boolean;
  onClose: () => void;
  /** What the member tried to pay for, e.g. "Placing this order". */
  feature: string;
  /** What they can do instead, if anything. */
  alternative?: string;
};

/**
 * The website's PaymentsUnavailableDialog: shown wherever a member reaches a payment or card step. Payments and cards
 * need a licensed payment provider that Ourlime has not switched on yet, so nothing is charged.
 */
export default function PaymentsUnavailableModal({ visible, onClose, feature, alternative }: PaymentsUnavailableModalProps) {
  const message = `${feature} needs a card or online payment. Ourlime is still setting up its payment provider, so card payments, wallet top-ups and paid features are switched off for now.\n\nNothing has been charged.${alternative ? `\n\n${alternative}` : ''}`;
  return <CustomModal visible={visible} type="info" title="Payments aren't available yet" message={message} confirmText="Got it" onConfirm={onClose} onClose={onClose} />;
}
