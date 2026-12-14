// apps/mobile/src/contexts/TabBarVisibilityContext.tsx
// Context to control tab bar visibility for immersive screens like thread detail.
//
// Each caller hides and shows the tab bar under its own key; the bar is visible only while no
// key holds it (rules in utils/tabBarHolds.ts). So a bottom sheet that closes on the patient
// chart releases its own hold and the chart's hold keeps the bar hidden.

import React, { createContext, useContext, useCallback, useMemo, useState } from 'react';
import {
  holdTabBar,
  releaseTabBar,
  tabBarVisible,
  type TabBarHolds,
} from '../utils/tabBarHolds';

interface TabBarVisibilityContextType {
  isTabBarVisible: boolean;
  /** `key` hides the tab bar until `showTabBar(key)`. */
  hideTabBar: (key: string) => void;
  /** Releases `key`'s hold; the bar shows once no other key holds it. */
  showTabBar: (key: string) => void;
}

const TabBarVisibilityContext = createContext<TabBarVisibilityContextType>({
  isTabBarVisible: true,
  hideTabBar: () => {},
  showTabBar: () => {},
});

export const useTabBarVisibility = () => useContext(TabBarVisibilityContext);

export const TabBarVisibilityProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [holds, setHolds] = useState<TabBarHolds>([]);

  const hideTabBar = useCallback((key: string) => {
    setHolds((h) => holdTabBar(h, key));
  }, []);

  const showTabBar = useCallback((key: string) => {
    setHolds((h) => releaseTabBar(h, key));
  }, []);

  const isTabBarVisible = tabBarVisible(holds);
  const value = useMemo(
    () => ({ isTabBarVisible, hideTabBar, showTabBar }),
    [isTabBarVisible, hideTabBar, showTabBar],
  );

  return (
    <TabBarVisibilityContext.Provider value={value}>
      {children}
    </TabBarVisibilityContext.Provider>
  );
};
