// apps/mobile/src/components/ui/LoadingScreen.tsx
// Full-screen loading overlay with logo, spinner, and smooth fade in/out.
// Uses useColorScheme() directly so it works outside of ThemeProvider.
// Renders as an absolute overlay — fades out when `visible` becomes false,
// then calls `onHidden` so the parent can unmount it.

import React, { useEffect, useState } from 'react';
import {
  Text,
  StyleSheet,
  ActivityIndicator,
  StatusBar,
  useColorScheme,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  Easing,
  runOnJS,
} from 'react-native-reanimated';
import { lightColors, darkColors } from '../../utils/colors';
import { OrgLogo } from '../org/OrgLogo';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import { typeStyles } from '../../theme/typography';

interface LoadingScreenProps {
  /** Whether the loading screen should be showing */
  visible: boolean;
  /** Status message displayed under the spinner */
  message?: string;
  /** Called after the fade-out animation completes so the parent can unmount */
  onHidden?: () => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  visible,
  message = 'Loading...',
  onHidden,
}) => {
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const { displayName } = useOrgProfile();

  // Track whether we should render at all (stays true during fade-out)
  const [mounted, setMounted] = useState(true);

  const containerOpacity = useSharedValue(0);
  const logoScale = useSharedValue(0.85);
  const textOpacity = useSharedValue(0);

  // Fade-in on mount
  useEffect(() => {
    containerOpacity.value = withTiming(1, {
      duration: 400,
      easing: Easing.out(Easing.ease),
    });
    logoScale.value = withTiming(1, {
      duration: 500,
      easing: Easing.out(Easing.back(1.2)),
    });
    textOpacity.value = withDelay(
      250,
      withTiming(1, { duration: 350, easing: Easing.out(Easing.ease) }),
    );
  }, []);

  // Fade-out when visible becomes false
  useEffect(() => {
    if (!visible) {
      containerOpacity.value = withTiming(
        0,
        { duration: 350, easing: Easing.in(Easing.ease) },
        (finished) => {
          if (finished) {
            runOnJS(setMounted)(false);
            if (onHidden) {
              runOnJS(onHidden)();
            }
          }
        },
      );
    }
  }, [visible]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: logoScale.value }],
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
  }));

  if (!mounted) return null;

  const theme = isDark ? darkColors : lightColors;
  const bg = theme.background;
  const textColor = theme.text;
  const subtextColor = theme.textSecondary;

  return (
    <Animated.View style={[styles.container, { backgroundColor: bg }, containerStyle]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />

      <Animated.View style={[styles.logoContainer, logoStyle]}>
        <OrgLogo style={styles.logoImage} color={textColor} />
      </Animated.View>

      <ActivityIndicator size="large" color={subtextColor} style={styles.spinner} />

      <Animated.View style={[styles.textContainer, textStyle]}>
        <Text style={[styles.title, { color: textColor }]} numberOfLines={2}>
          {displayName}
        </Text>
        <Text style={[styles.subtitle, { color: subtextColor }]}>{message}</Text>
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
  },
  logoContainer: {
    marginBottom: 24,
  },
  logoImage: {
    width: 80,
    height: 80,
    borderRadius: 20,
  },
  spinner: {
    marginVertical: 16,
  },
  textContainer: {
    alignItems: 'center',
  },
  title: {
    ...typeStyles.pageTitle,
    marginTop: 8,
  },
  subtitle: {
    ...typeStyles.body,
    marginTop: 8,
  },
});
