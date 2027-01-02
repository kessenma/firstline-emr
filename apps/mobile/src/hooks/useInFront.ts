// apps/mobile/src/hooks/useInFront.ts
//
// True while the screen that holds the caller is the one in front: its navigator says it has
// focus and the app itself is active. The Data Exchange section (admin parity M6f) moves a run
// forward only while this holds, as the web section does only while its page is visible.
// Reads NavigationContext with a fallback, as useSecureScreen does, so suites that stub
// '@react-navigation/native' without it still load.

import { createContext, useContext, useEffect, useState, type ContextType } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

const NoNavigation = createContext<ContextType<typeof NavigationContext>>(undefined);

export function useInFront(): boolean {
  const navigation = useContext(NavigationContext ?? NoNavigation);
  const [focused, setFocused] = useState<boolean>(() => navigation?.isFocused() ?? true);
  const [appState, setAppState] = useState<AppStateStatus>(() => AppState.currentState ?? 'active');

  useEffect(() => {
    if (!navigation) return;
    setFocused(navigation.isFocused());
    const offFocus = navigation.addListener('focus', () => setFocused(true));
    const offBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      offFocus();
      offBlur();
    };
  }, [navigation]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', setAppState);
    return () => sub.remove();
  }, []);

  return focused && appState === 'active';
}
