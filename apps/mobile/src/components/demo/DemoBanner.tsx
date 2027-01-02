// apps/mobile/src/components/demo/DemoBanner.tsx
//
// The line a demo server asks every client to show (docs/features/demo-mode-contract.md,
// section 6), with "Leave the demo" and a close button. Mounted once, above every signed-in
// screen, by DemoFrame. It covers the top safe area itself; the screens below it get none.
//
// Closed, it stays closed for that visitor on this phone (services/demoBannerClosed.ts);
// Profile then offers "Leave the demo" and still shows the demo account box, and the screens'
// headers show a small "Demo" mark (DemoHeaderMark) that brings the banner back.
//
// For a visitor's own session (the profile carries `demo.setup`) a second line says what their
// demo shows, surgical missions or telehealth, with the switch (org-modules D14; the web's
// words, DEMO_SETUP_TEXT; services/demoSetup.ts).

import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { DEMO_BANNER_CLOSE_LABEL, DEMO_SETUP_TEXT, otherSetup, type DemoSetup } from '@firstline/shared/demo';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing } from '../../utils/theme';
import { askToLeaveDemo, LEAVE_DEMO_TEXT } from './leaveDemoPrompt';
import { CHROME_MAX_FONT_SCALE } from '../../utils/textScale';
import { typeStyles } from '../../theme/typography';

// The banner is fixed chrome above scrolling content: large text wraps, but is capped like
// all chrome so the banner can't take over a small screen.
const MAX_FONT_SCALE = CHROME_MAX_FONT_SCALE;

interface DemoBannerProps {
  /** The server's wording (`demo.notice`), shown as is. */
  notice: string;
  /** The close button. Without it the banner has none. */
  onClose?: () => void;
  /**
   * `demo.setup` of the profile: present (null or an answer) only for a visitor's own session.
   * Undefined: no second line. No answer yet reads as surgical missions (today's demo).
   */
  setup?: DemoSetup | null;
  /** Switch to the other answer; resolves with the server's sentence when it did not work. */
  onSwitchSetup?: (to: DemoSetup) => Promise<string | null>;
}

export const DemoBanner: React.FC<DemoBannerProps> = ({ notice, onClose, setup, onSwitchSetup }) => {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { logout } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const [switching, setSwitching] = useState(false);

  const confirmLeave = () => askToLeaveDemo(logout, setLeaving);
  const shown: DemoSetup | null = setup === undefined || !onSwitchSetup ? null : setup ?? 'surgical';
  const switchSetup = async () => {
    if (!shown || !onSwitchSetup || switching) return;
    setSwitching(true);
    const problem = await onSwitchSetup(otherSetup(shown)).catch(() => null);
    setSwitching(false);
    if (problem) Alert.alert(DEMO_SETUP_TEXT.title, problem);
  };

  return (
    <View
      style={[
        styles.bar,
        {
          paddingTop: insets.top + spacing.xs,
          paddingLeft: Math.max(insets.left, spacing.md),
          paddingRight: Math.max(insets.right, spacing.md),
          backgroundColor: colors.surfaceTertiary,
          borderBottomColor: colors.border,
        },
      ]}
    >
      <View style={styles.lines}>
        <Text
          style={[styles.notice, { color: colors.text }]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
          accessibilityRole="text"
        >
          {notice}
        </Text>
        {shown ? (
          <View style={styles.setupLine} testID={`demo-setup-${shown}`}>
            <Text style={[styles.notice, { color: colors.text }]} maxFontSizeMultiplier={MAX_FONT_SCALE}>
              {DEMO_SETUP_TEXT.showing(shown)}
            </Text>
            <TouchableOpacity
              onPress={() => void switchSetup()}
              disabled={switching}
              accessibilityRole="button"
              accessibilityLabel={DEMO_SETUP_TEXT.switchTo(shown)}
              accessibilityState={{ disabled: switching, busy: switching }}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              testID="demo-setup-switch"
            >
              <Text
                style={[styles.switchText, { color: switching ? colors.textSecondary : colors.text }]}
                maxFontSizeMultiplier={MAX_FONT_SCALE}
              >
                {DEMO_SETUP_TEXT.switchTo(shown)}
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
      <TouchableOpacity
        onPress={confirmLeave}
        disabled={leaving}
        accessibilityRole="button"
        accessibilityLabel={LEAVE_DEMO_TEXT.action}
        hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
      >
        <Text
          style={[styles.leave, { color: leaving ? colors.textSecondary : colors.text }]}
          maxFontSizeMultiplier={MAX_FONT_SCALE}
        >
          {LEAVE_DEMO_TEXT.action}
        </Text>
      </TouchableOpacity>
      {onClose ? (
        <TouchableOpacity
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={DEMO_BANNER_CLOSE_LABEL}
          hitSlop={{ top: 12, bottom: 12, left: 10, right: 12 }}
          style={styles.close}
          testID="demo-banner-close"
        >
          <X size={18} color={colors.text} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  lines: {
    flex: 1,
    gap: 2,
  },
  notice: {
    ...typeStyles.caption,
  },
  setupLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.xs,
  },
  switchText: {
    ...typeStyles.label,
    textDecorationLine: 'underline',
  },
  close: {
    marginLeft: -spacing.xs,
    padding: 2,
  },
  leave: {
    ...typeStyles.label,
    textDecorationLine: 'underline',
  },
});

export default DemoBanner;
