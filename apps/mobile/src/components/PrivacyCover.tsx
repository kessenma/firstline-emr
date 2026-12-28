// apps/mobile/src/components/PrivacyCover.tsx
//
// A plain cover (the Firstline mark on the app background) over the app while it isn't
// active, so the app switcher shows the cover instead of a chart. When and where:
// utils/privacyCover.ts. It appears at once (the system takes its picture right away) and
// leaves with a short opacity fade when the app is back. Rendered last at the app's root;
// a React Native Modal is its own window, so screens in one (the media viewer) render their
// own <PrivacyCover />.

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Platform,
  StyleSheet,
  useColorScheme,
  type AppStateStatus,
} from 'react-native';
import { FirstlineMark } from './icons/FirstlineMark';
import { TokenStorage } from '../services/TokenStorage';
import { COVER_FADE_OUT_MS, shouldCover } from '../utils/privacyCover';
import { darkColors, lightColors } from '../utils/colors';

function coverNow(appState: AppStateStatus): boolean {
  return shouldCover({
    appState,
    signedIn: !!TokenStorage.getAuthToken(),
    platform: Platform.OS,
    androidApi: Platform.OS === 'android' ? Number(Platform.Version) : undefined,
  });
}

export function PrivacyCover() {
  const isDark = useColorScheme() === 'dark';
  const [covered, setCovered] = useState(false);
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (coverNow(next)) {
        opacity.stopAnimation();
        opacity.setValue(1);
        setCovered(true);
        return;
      }
      if (next !== 'active') return;
      Animated.timing(opacity, {
        toValue: 0,
        duration: COVER_FADE_OUT_MS,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setCovered(false);
      });
    });
    return () => sub.remove();
  }, [opacity]);

  if (!covered) return null;
  return (
    <Animated.View
      testID="privacy-cover"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        StyleSheet.absoluteFill,
        styles.cover,
        { backgroundColor: (isDark ? darkColors : lightColors).background, opacity },
      ]}
    >
      <FirstlineMark size={88} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: {
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10000,
    elevation: 10000,
  },
});

export default PrivacyCover;
