import ComingSoonRouteScreen from '@/components/pageAccess/ComingSoonRouteScreen';

/** Directive OL-ENG-01 POL-02: no wallet, stored value, top-ups or transfers until Finance/Legal clear them. */
export default function WalletRoute() {
  return <ComingSoonRouteScreen title="Wallet is not available" description="Ourlime does not hold money, sell stored credit or move money between members. Nothing has been charged. Never enter a card number or PIN to claim credit." />;
}
