import { Redirect, type Href } from 'expo-router';

/** The member's campaigns (status, results, pause and resume) are the Ads page itself. */
export default function ManageAdsRedirect() {
  return <Redirect href={'/ads' as Href} />;
}
