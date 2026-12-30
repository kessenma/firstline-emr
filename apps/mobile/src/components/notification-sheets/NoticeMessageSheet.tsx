// apps/mobile/src/components/notification-sheets/NoticeMessageSheet.tsx
//
// The quick sheet for a notice that is mostly its message: an icon, the message, an optional
// line under it, and up to one button (docs/features/notification-taps, D5). The account,
// web-only and admins-only sheets are built on it. Theme colours only.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { BottomSheet } from '../BottomSheet';
import { Button, type ButtonIcon } from '../ui/Button';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing } from '../../utils/theme';
import { typeStyles } from '../../theme/typography';

export interface NoticeMessageSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  icon: LucideIcon;
  message?: string | null;
  /** One more line under the message (why it opens on the web, who may open it). */
  note?: string | null;
  /** The primary button; none when the sheet only tells. */
  action?: { label: string; onPress: () => void; icon?: ButtonIcon; testID?: string } | null;
  /** Content between the message and the button (the web-only row). */
  children?: React.ReactNode;
  testID?: string;
}

const line = (size: number) => Math.round(size * 1.35);

export function NoticeMessageSheet({
  visible,
  onClose,
  title,
  icon: Icon,
  message,
  note,
  action,
  children,
  testID,
}: NoticeMessageSheetProps) {
  const colors = useThemeColors();
  return (
    // The button sits at the sheet's bottom: hide the tab bar so it can't draw over it (seen
    // on the simulator after the light/dark switch; utils/sheetTabBar.ts).
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={title}
      snapPoint={50}
      showHandle
      showCloseButton
      hideTabBarWhileOpen
    >
      <View style={styles.container} testID={testID}>
        <View style={[styles.iconCircle, { backgroundColor: colors.primary + '15' }]}>
          <Icon size={28} color={colors.primary} />
        </View>
        {message ? (
          <Text style={[styles.message, { color: colors.text }]} testID={testID ? `${testID}-message` : undefined}>
            {message}
          </Text>
        ) : null}
        {note ? <Text style={[styles.note, { color: colors.textSecondary }]}>{note}</Text> : null}
        {children ? <View style={styles.children}>{children}</View> : null}
        {action ? (
          <Button
            onPress={action.onPress}
            leftIcon={action.icon}
            style={styles.button}
            testID={action.testID}
          >
            {action.label}
          </Button>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.base,
    gap: spacing.md,
  },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  message: {
    ...typeStyles.body,
    lineHeight: line(typeStyles.body.fontSize ?? 16),
    textAlign: 'center',
  },
  note: {
    ...typeStyles.caption,
    lineHeight: line(typeStyles.caption.fontSize ?? 13),
    textAlign: 'center',
  },
  children: {
    alignSelf: 'stretch',
  },
  button: {
    alignSelf: 'stretch',
    marginTop: spacing.sm,
  },
});
