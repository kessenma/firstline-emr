// apps/mobile/src/hooks/useSecureScreen.ts
//
// Hold the screen protection while the calling screen is the one in view (and `active`):
// chart, anesthesia record, message thread and media viewer, and the screens that list patient
// names (utils/patientNameScreens.ts). See services/secureScreen.ts.
//
// "In view" follows the navigator's focus events, not mounting: a chart left open in the
// Patients stack stays mounted while the person is on Profile or another tab, and that tab
// must be capturable. A screen pushed over the chart (a sub-screen) takes focus too, and
// holds the protection itself if it shows patient data. Outside a navigator (a test, a
// component rendered on its own) the screen counts as in view while mounted.

import { createContext, useContext, useEffect, useState, type ContextType } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { holdSecureScreen } from '../services/secureScreen';

// Test files that stub '@react-navigation/native' without NavigationContext get this empty one
// (no navigator: the screen counts as in view while mounted).
const NoNavigation = createContext<ContextType<typeof NavigationContext>>(undefined);

/** Whether a screen holds the protection: asked for, and in view. */
export function secureScreenHeld(active: boolean, focused: boolean): boolean {
  return active && focused;
}

export function useSecureScreen(active: boolean = true): void {
  const navigation = useContext(NavigationContext ?? NoNavigation);
  const [focused, setFocused] = useState<boolean>(() => navigation?.isFocused() ?? true);

  useEffect(() => {
    if (!navigation) {
      setFocused(true);
      return undefined;
    }
    setFocused(navigation.isFocused());
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);

  const held = secureScreenHeld(active, focused);
  useEffect(() => {
    if (!held) return undefined;
    return holdSecureScreen();
  }, [held]);
}

export default useSecureScreen;
