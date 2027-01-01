// apps/mobile/src/hooks/useBackToNotifications.ts
//
// Back on a screen a notice opened goes back to the Notifications tab (docs/features/
// notification-taps, D7). The screen is popped off its tab's stack first, so the Dashboard tab
// isn't left showing an old chart, and the tab's own first screen is there next time.
//
// Every way back counts: the screen's Back button, Android's Back and the iOS swipe all remove
// the screen with GO_BACK or POP, and `beforeRemove` hears each of them. Leaving another way
// (a tap on the Dashboard tab pops to its top, another chart pushed on top) stays where it is.
//
// The navigation object comes in as an argument: this file loads no navigation library, so
// tests drive it with a stand-in.

import { useCallback, useEffect } from 'react';

/** The parts of a stack screen's navigation object used here. */
export interface BackNavigation {
  addListener: (
    event: 'beforeRemove',
    callback: (e: { data: { action: { type: string } } }) => void,
  ) => () => void;
  getParent: () => { navigate: (name: string) => void } | undefined;
  getState: () => { index: number } | undefined;
  goBack: () => void;
  dispatch: (action: { type: string; payload?: object }) => void;
  navigate: (name: string) => void;
}

/** Whether leaving the screen with this action goes on to the Notifications tab. */
export function returnsToNotifications(actionType: string | undefined, fromNotification: boolean): boolean {
  return fromNotification && (actionType === 'GO_BACK' || actionType === 'POP');
}

/**
 * Registers the return for a screen a notice opened, and gives its Back button.
 * `rootRoute`: the tab stack's first screen, put in place when the notice's screen is the
 * only one on the stack (it shouldn't be: notices open screens with `initial: false`).
 */
export function useBackToNotifications(
  navigation: BackNavigation,
  fromNotification: boolean | undefined,
  rootRoute?: string,
): () => void {
  useEffect(() => {
    if (!fromNotification) return undefined;
    return navigation.addListener('beforeRemove', (e) => {
      if (!returnsToNotifications(e.data.action.type, true)) return;
      const tabs = navigation.getParent();
      // After the pop has gone through.
      setTimeout(() => (tabs ?? navigation).navigate('Notifications'), 0);
    });
  }, [navigation, fromNotification]);

  return useCallback(() => {
    const index = navigation.getState()?.index ?? 0;
    if (index > 0) {
      navigation.goBack(); // beforeRemove (above) goes on to Notifications
      return;
    }
    if (rootRoute) navigation.dispatch({ type: 'REPLACE', payload: { name: rootRoute } });
    (navigation.getParent() ?? navigation).navigate('Notifications');
  }, [navigation, rootRoute]);
}
