// apps/mobile/src/components/admin/shared/WebOnlyPartRow.tsx
//
// A part of an admin section that stays on the web admin (docs/features/admin-parity, D5): a
// row with the part's name, one line on why (from the shared list), and "Open on the web",
// which opens the server's web admin in the browser. Used for a mission's cases and anesthesia
// settings (Q7); backup restore and the anesthesia editors use it too once ported.

import React, { useCallback } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ExternalLink } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { getBaseUrl } from '../../../config';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import {
  webOnlyPartUrl,
  webOnlyPartWhy,
  type AdminWebOnlyPart,
} from '../../../utils/admin/webOnlyParts';

interface WebOnlyPartRowProps {
  /** The shared part key ("<section id>/<part>"): its line on why comes from the shared list. */
  part: AdminWebOnlyPart;
  /** What the row names ("Cases settings"). */
  title: string;
  /** A page of its own on the server; the web admin at the part's section otherwise. */
  path?: string;
  testID?: string;
}

const line = (size: number) => Math.round(size * 1.3);

interface WebLinkRowProps {
  /** What the row names. */
  title: string;
  /** One line on why it is on the web. */
  why: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

/**
 * The row itself: a name, one line on why, and "Open on the web". WebOnlyPartRow fills it from
 * the shared list; a notice about a web-only page (notification-sheets/WebOnlyNoticeSheet)
 * fills it from the notice.
 */
export const WebLinkRow: React.FC<WebLinkRowProps> = ({ title, why, onPress, disabled, testID }) => {
  const colors = useThemeColors();
  return (
    <TouchableOpacity
      style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="link"
      accessibilityLabel={`${title}: open on the web`}
      accessibilityHint={why}
      testID={testID}
    >
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.why, { color: colors.textSecondary }]}>{why}</Text>
        <Text style={[styles.open, { color: colors.text }]}>Open on the web</Text>
      </View>
      <ExternalLink size={18} color={colors.textSecondary} />
    </TouchableOpacity>
  );
};

export const WebOnlyPartRow: React.FC<WebOnlyPartRowProps> = ({ part, title, path, testID }) => {
  const url = webOnlyPartUrl(getBaseUrl(), part, path);

  const open = useCallback(() => {
    if (url) Linking.openURL(url).catch(() => {});
  }, [url]);

  return <WebLinkRow title={title} why={webOnlyPartWhy(part)} onPress={open} disabled={!url} testID={testID} />;
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    minHeight: 44,
  },
  text: { flex: 1, gap: 2 },
  title: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
    fontWeight: typography.fontWeight.semibold,
  },
  why: { fontSize: typography.fontSize.sm, lineHeight: line(typography.fontSize.sm) },
  open: {
    fontSize: typography.fontSize.sm,
    lineHeight: line(typography.fontSize.sm),
    fontWeight: typography.fontWeight.semibold,
    textDecorationLine: 'underline',
  },
});

export default WebOnlyPartRow;
