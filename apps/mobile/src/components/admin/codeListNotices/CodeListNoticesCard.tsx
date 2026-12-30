// apps/mobile/src/components/admin/codeListNotices/CodeListNoticesCard.tsx
//
// "Your staff terms may need the code list notices": shown once at the top of the admin
// dashboard when the organization published its own staff terms and they lack the code list
// notices (Q107), until the admin closes it, once per account (Q124). The web's
// CodeListNoticesReminderView, on the phone (admin parity M7). "Open Legal Documents" opens
// that section here in the app (it is on the phone since M6d).

import React from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Check, ClipboardCopy, Info, X } from 'lucide-react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { Button } from '../../ui/Button';
import { borderRadius, spacing } from '../../../utils/theme';
import { typeStyles } from '../../../theme/typography';
import { STAFF_TERMS_DOCS_URL } from '../../../utils/admin/codeListNotices';
import type { CodeListNoticesReminderVm } from '../../../viewModels/admin/useCodeListNoticesReminder';

interface Props {
  vm: CodeListNoticesReminderVm;
  /** Opens the Legal Documents section in the app. */
  onOpenLegalDocuments: () => void;
}

export function CodeListNoticesCard({ vm, onOpenLegalDocuments }: Props) {
  const colors = useThemeColors();
  if (!vm.visible) return null;
  return (
    <View
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      testID="code-list-notices-reminder"
    >
      <View style={styles.header}>
        <Info size={20} color={colors.textSecondary} style={styles.icon} />
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          Your staff terms may need the code list notices
        </Text>
        <TouchableOpacity
          onPress={vm.dismiss}
          style={styles.close}
          accessibilityRole="button"
          accessibilityLabel="Don't show this again"
          testID="code-list-notices-dismiss"
          hitSlop={8}
        >
          <X size={20} color={colors.text} />
        </TouchableOpacity>
      </View>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        Firstline's built-in staff terms now end with a short Code lists section: the notices for the
        LOINC and RxNorm lists that come with Firstline. Your organization's own staff terms don't
        include it yet. When you next edit them, you may want to add it.
      </Text>
      <View style={styles.buttons}>
        <Button
          variant="outline"
          size="sm"
          onPress={vm.toggleText}
          testID="code-list-notices-toggle"
        >
          {vm.showText ? 'Hide the text' : 'Show the text'}
        </Button>
        <Button
          variant="outline"
          size="sm"
          leftIcon={vm.copied ? Check : ClipboardCopy}
          onPress={vm.copy}
          testID="code-list-notices-copy"
        >
          {vm.copied ? 'Copied' : 'Copy the section'}
        </Button>
        <Button variant="outline" size="sm" onPress={onOpenLegalDocuments} testID="code-list-notices-open-legal">
          Open Legal Documents
        </Button>
      </View>
      <TouchableOpacity
        onPress={() => void Linking.openURL(STAFF_TERMS_DOCS_URL).catch(() => undefined)}
        accessibilityRole="link"
        style={styles.linkTouch}
      >
        <Text style={[styles.link, { color: colors.textSecondary }]}>About staff terms</Text>
      </TouchableOpacity>
      {vm.showText && vm.section ? (
        <View style={[styles.textBox, { borderColor: colors.border, backgroundColor: colors.background }]}>
          <Text style={[styles.sectionText, { color: colors.text }]} selectable testID="code-list-notices-text">
            {vm.section}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.base,
    marginBottom: spacing.base,
    gap: spacing.sm,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  icon: { marginTop: 2 },
  title: { ...typeStyles.cardTitle, flex: 1 },
  close: { minWidth: 34, minHeight: 34, alignItems: 'center', justifyContent: 'center', marginTop: -6 },
  body: typeStyles.body,
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  linkTouch: { alignSelf: 'flex-start' },
  link: { ...typeStyles.caption, textDecorationLine: 'underline', paddingVertical: spacing.xs },
  textBox: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.md },
  sectionText: typeStyles.caption,
});
