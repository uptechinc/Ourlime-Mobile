import { AppState } from 'react-native';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import { ViewTracker, type ViewItem } from '@/lib/helpers/viewTracking';

export { formatCompactCount, type ViewKind } from '@/lib/helpers/viewTracking';

type RecordViewsResult = { counted: number };

let sharedTracker: ViewTracker | null = null;

/**
 * The app-wide view tracker (website: lib/views/ViewTracker.ts). Screens call `viewTracker().track(kind, id)` once a
 * member has seen a post (half on screen for a second) or watched a Lime for a second; batches go to recordViews
 * every few seconds and whenever the app leaves the foreground.
 */
export function viewTracker(): ViewTracker {
  if (!sharedTracker) {
    const callable = httpsCallable<{ items: ViewItem[] }, RecordViewsResult>(getFunctions(app), 'recordViews');
    const tracker = new ViewTracker((items) => callable({ items }));
    AppState.addEventListener('change', (state) => {
      if (state !== 'active') void tracker.flush();
    });
    sharedTracker = tracker;
  }
  return sharedTracker;
}
