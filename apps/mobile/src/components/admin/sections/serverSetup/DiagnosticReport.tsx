// apps/mobile/src/components/admin/sections/serverSetup/DiagnosticReport.tsx
//
// Server Setup → the diagnostic report on the phone (admin parity M6c), as the web's
// DiagnosticReport.tsx: build it, read it whole, and copy it for a support request. The
// report holds setting names and states, versions and check results, no values, secrets or
// patient data, so it is copied as plain text (not the app's sensitive copy).

import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { Check, ClipboardCopy, FileText } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { useDiagnosticReportViewModel } from '../../../../viewModels/admin/useServerSetupViewModel';

export function DiagnosticReport() {
  const colors = useThemeColors();
  const vm = useDiagnosticReportViewModel();
  const [copied, setCopied] = useState(false);

  const copy = () => {
    if (!vm.text) return;
    Clipboard.setString(vm.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <View style={styles.gap} testID="server-report">
      <View style={styles.buttons}>
        <Button
          variant="outline"
          size="sm"
          leftIcon={FileText}
          onPress={() => void vm.build()}
          loading={vm.loading}
          testID="server-report-build"
        >
          {vm.text ? 'Build it again' : 'Build a diagnostic report'}
        </Button>
        {vm.text ? (
          <Button
            size="sm"
            leftIcon={copied ? Check : ClipboardCopy}
            onPress={copy}
            accessibilityLabel={copied ? 'Copied' : 'Copy the report'}
            testID="server-report-copy"
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
        ) : null}
      </View>
      {vm.error ? (
        <Text style={[styles.caption, { color: colors.error }]} accessibilityRole="alert">
          {vm.error}
        </Text>
      ) : null}
      {vm.text ? (
        <>
          <Text style={[styles.caption, { color: colors.textSecondary }]}>
            This is the whole report. It has setting names and states, versions and check results, but no values,
            secrets or patient data. Read it before you share it.
          </Text>
          <ScrollView
            style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}
            nestedScrollEnabled
            horizontal={false}
          >
            <Text style={[styles.code, { color: colors.text }]} selectable testID="server-report-text">
              {vm.text}
            </Text>
          </ScrollView>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  caption: { ...typeStyles.caption },
  code: { ...typeStyles.code },
  box: { maxHeight: 320, borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm },
});
