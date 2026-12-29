import { Redirect } from 'expo-router';

/** Links to /chat open the Chat tab, with the tab bar. */
export default function ChatIndexRoute() {
  return <Redirect href="/(tabs)/Chat" />;
}
