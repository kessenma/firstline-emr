// apps/mobile/src/components/modules/ModuleOffScreen.tsx
//
// The "switched off" screen (docs/features/org-modules/README.md, D10, D12): what a screen of a
// module shows while the module is off, also when a deep link or a notice opened it. The title
// and the sentence are the web's (apps/web/components/modules/ModuleOffPage.tsx): the sentence
// is `moduleOffMessage` from the shared list, so it names the module an admin has to switch on
// first (the anesthesia record needs surgery).
//
// `moduleScreen(key, Screen)` gives a navigator screen that draws `Screen` only while the module
// is on (hooks/useModule.ts) and this screen otherwise; `ModuleOffRoute` is the stack screen a
// notice for a switched-off module opens (utils/notifications/target.ts).
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isModuleKey, moduleOffMessage, SURGERY_MODULE, type ModuleKey } from '@firstline/shared/modules';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useModule } from '../../hooks/useModule';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import { useBackToNotifications, type BackNavigation } from '../../hooks/useBackToNotifications';
import { spacing, borderRadius } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';

export const MODULE_OFF_TITLE = 'Switched off';

/** The screen itself: title, the module's sentence, and a way back. */
export function ModuleOffScreen({ module, onBack }: { module: ModuleKey; onBack: () => void }) {
  const colors = useThemeColors();
  const { profile } = useOrgProfile();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={styles.body} testID="module-off" accessibilityLiveRegion="polite">
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
          {MODULE_OFF_TITLE}
        </Text>
        <Text style={[styles.text, { color: colors.textSecondary }]} testID="module-off-message">
          {moduleOffMessage(module, profile)}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onBack}
          style={[styles.back, { borderColor: colors.borderStrong }]}
          testID="module-off-back"
        >
          <Text style={[styles.backText, { color: colors.text }]}>Back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

/** What a stack screen of the Patients tab gets from the navigator (the parts read here). */
interface StackScreenProps {
  navigation: BackNavigation & { canGoBack?: () => boolean };
  route: { params?: { module?: string; fromNotification?: boolean } | object };
}

/** The tab stack's first screen: Back goes there when nothing is under this screen. */
const ROOT_ROUTE = 'PatientDashboard';

/**
 * The switched-off screen as a stack screen. Back returns to the Notifications tab when a
 * notice opened it (notification taps D7), otherwise to the screen underneath. A link opened
 * from another tab leaves it alone on the Patients stack: Back then puts the dashboard in its
 * place, so the Patients tab doesn't open on the switched-off screen again.
 */
export function ModuleOffRoute({ navigation, route, module }: StackScreenProps & { module?: ModuleKey }) {
  const params = (route.params ?? {}) as { module?: string; fromNotification?: boolean };
  const key: ModuleKey = module ?? (isModuleKey(params.module) ? params.module : SURGERY_MODULE);
  const backToNotices = useBackToNotifications(navigation, params.fromNotification, ROOT_ROUTE);
  const onBack = () => {
    if (params.fromNotification) backToNotices();
    else if ((navigation.getState()?.index ?? 0) > 0) navigation.goBack();
    else navigation.dispatch({ type: 'REPLACE', payload: { name: ROOT_ROUTE } });
  };
  return <ModuleOffScreen module={key} onBack={onBack} />;
}

/**
 * A navigator screen of a module: `Screen` while the module is on, the switched-off screen
 * while it is off. Call it once, outside render (React Navigation remounts a screen whose
 * component changes identity).
 */
export function moduleScreen<P extends object>(key: ModuleKey, Screen: React.ComponentType<P>): React.FC<P> {
  const Gated: React.FC<P> = (props) => {
    const on = useModule(key);
    if (on) return <Screen {...props} />;
    return <ModuleOffRoute {...(props as unknown as StackScreenProps)} module={key} />;
  };
  Gated.displayName = `ModuleScreen(${key}, ${Screen.displayName ?? Screen.name ?? 'Screen'})`;
  return Gated;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.lg,
  },
  title: { ...typeStyles.sectionTitle, textAlign: 'center' },
  text: { ...typeStyles.body, textAlign: 'center' },
  back: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
  },
  backText: typeStyles.bodyStrong,
});
