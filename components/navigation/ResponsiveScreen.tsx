import type { ReactElement } from 'react';
import ReadableColumn from '@/components/ui/ReadableColumn';
import { READABLE_COLUMN_WIDTH, WIDE_COLUMN_WIDTH } from '@/lib/helpers/responsiveLayout';

type ScreenLayoutProps = {
  route: { name: string };
  children: ReactElement;
};

/** Groups with their own stack use the layouts below on that stack, so their screens still slide across the whole window. */
const NESTED_STACKS = ['(tabs)', 'admin', 'ads', 'ehub', 'help', 'market'];
/** Edge to edge by design (videos, games, the sign-in artwork) or already laid out for tablets by the screen itself (notifications shares its column with the modal version). */
const FULL_WIDTH_SCREENS = ['index', 'limes/viewer', 'profile/limes', 'notifications', 'events/[id]', 'settings/release-notes', 'wordle-game', '(auth)/login', '(auth)/register', '+not-found'];
const FULL_WIDTH_GROUPS = ['games/', 'triniGeoGuesser/'];
const WIDE_GROUPS = ['eLearning/', 'projectManagement', 'communities/index'];

/** screenLayout of the root stack: picks the width for each route. */
export function renderRootScreen({ route, children }: ScreenLayoutProps): ReactElement {
  const { name } = route;
  if (NESTED_STACKS.includes(name) || FULL_WIDTH_SCREENS.includes(name) || FULL_WIDTH_GROUPS.some((group) => name.startsWith(group))) return children;
  const isWide = WIDE_GROUPS.some((group) => name.startsWith(group));
  return <ReadableColumn maxWidth={isWide ? WIDE_COLUMN_WIDTH : READABLE_COLUMN_WIDTH}>{children}</ReadableColumn>;
}

/** screenLayout of the tab bar: every tab is a column except Limes, which is full-screen video. */
export function renderTabScreen({ route, children }: ScreenLayoutProps): ReactElement {
  return route.name === 'Limes' ? children : <ReadableColumn>{children}</ReadableColumn>;
}

/** screenLayout for stacks of reading screens and forms. */
export function renderReadableScreen({ children }: ScreenLayoutProps): ReactElement {
  return <ReadableColumn>{children}</ReadableColumn>;
}

/** screenLayout for stacks of catalogues and tables. */
export function renderWideScreen({ children }: ScreenLayoutProps): ReactElement {
  return <ReadableColumn maxWidth={WIDE_COLUMN_WIDTH}>{children}</ReadableColumn>;
}
