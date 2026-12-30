// apps/mobile/src/components/admin/sections/testing/TestingView.tsx
//
// Admin → Testing (admin parity M6e): what the web's server-rendered Testing section shows,
// read from GET /api/admin/test-accounts/overview (utils/admin/testingSection.ts). The
// dashboard lists this section only where test accounts are switched on, as the web does.
// Each set is a card (D13) with its accounts behind a toggle. Removing a set opens the web's
// section. No password is shown: none is kept.

import React, { useState } from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { AlertTriangle, ChevronDown, ChevronRight, ExternalLink, FlaskConical } from 'lucide-react-native';
import { TEST_ACCOUNTS_ON_NOTICE, type TestAccountSetView } from '@firstline/shared/test-accounts';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { getBaseUrl } from '../../../../config';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { EmptyState, ErrorState, LoadingState } from '../../shared';
import {
  NO_PASSWORDS_TEXT,
  NO_SETS_TEXT,
  REMOVE_ON_WEB_TEXT,
  TESTING_DOCS_URL,
  VIEWER_IS_TEST_ACCOUNT_TEXT,
  accountText,
  countsText,
  endText,
  setSummaryText,
  staleText,
  testingWebUrl,
  whyOnText,
} from '../../../../utils/admin/testingSection';
import { useTestingViewModel } from '../../../../viewModels/admin/useTestingViewModel';

const open = (url: string | null) => {
  if (url) Linking.openURL(url).catch(() => {});
};

export const TestingView: React.FC = () => {
  const colors = useThemeColors();
  const vm = useTestingViewModel();
  const [openSets, setOpenSets] = useState<string[]>([]);

  if (vm.loading && !vm.overview) return <LoadingState message="Loading test accounts..." style={styles.state} />;
  if (vm.error && !vm.overview) {
    return <ErrorState message={vm.error} onRetry={() => void vm.reload()} showDetails={false} />;
  }
  if (vm.off || !vm.overview) {
    return (
      <EmptyState
        icon={FlaskConical}
        title="Test accounts are off"
        message="This server doesn't have test accounts switched on."
        style={styles.state}
      />
    );
  }

  const { sets, status, viewerIsTestAccount } = vm.overview;
  const webUrl = testingWebUrl(getBaseUrl());
  const toggle = (label: string) =>
    setOpenSets(prev => (prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label]));

  const renderSet = ({ item: set }: { item: TestAccountSetView }) => {
    const stale = staleText(set, vm.readAt, status.staleAfterDays);
    const shown = openSets.includes(set.label);
    const Chevron = shown ? ChevronDown : ChevronRight;
    return (
      <View
        style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        testID={`testing-set-${set.label}`}
      >
        <Text style={[styles.title, { color: colors.text }]}>{set.label}</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{endText(set)}</Text>
        {stale ? <Text style={[styles.label, { color: colors.text }]}>{stale}</Text> : null}
        <Text style={[styles.body, { color: colors.textSecondary }]}>{setSummaryText(set)}</Text>
        <TouchableOpacity
          style={styles.toggle}
          onPress={() => toggle(set.label)}
          accessibilityRole="button"
          accessibilityState={{ expanded: shown }}
          accessibilityLabel={`Accounts of ${set.label}`}
        >
          <Chevron size={16} color={colors.text} />
          <Text style={[styles.label, { color: colors.text }]}>Accounts</Text>
        </TouchableOpacity>
        {shown
          ? set.accounts.map(account => (
              <Text key={account.id} style={[styles.caption, { color: colors.textSecondary }]}>
                {accountText(account)}
              </Text>
            ))
          : null}
      </View>
    );
  };

  return (
    <View style={styles.container} testID="admin-testing">
      <View style={styles.row}>
        <AlertTriangle size={18} color={colors.text} />
        <Text style={[styles.label, styles.flex, { color: colors.text }]}>{TEST_ACCOUNTS_ON_NOTICE}</Text>
      </View>
      <Text style={[styles.body, { color: colors.textSecondary }]}>{whyOnText(status)}</Text>
      <Text
        style={[styles.link, { color: colors.text }]}
        accessibilityRole="link"
        onPress={() => open(TESTING_DOCS_URL)}
      >
        How test accounts work
      </Text>

      {status.warnings.map(warning => (
        <View
          key={warning}
          style={[styles.row, styles.box, { borderColor: colors.border }]}
          accessibilityRole="alert"
        >
          <AlertTriangle size={18} color={colors.error} />
          <Text style={[styles.body, styles.flex, { color: colors.text }]}>{warning}</Text>
        </View>
      ))}

      {viewerIsTestAccount ? (
        <Text style={[styles.body, { color: colors.textSecondary }]}>{VIEWER_IS_TEST_ACCOUNT_TEXT}</Text>
      ) : (
        <>
          <Text style={[styles.body, { color: colors.text }]}>{countsText(status)}</Text>
          {sets.length === 0 ? (
            <Text style={[styles.body, { color: colors.textSecondary }]}>{NO_SETS_TEXT}</Text>
          ) : (
            <FlashList data={sets} renderItem={renderSet} keyExtractor={s => s.label} scrollEnabled={false} />
          )}
          {sets.length > 0 ? (
            <TouchableOpacity
              style={[styles.row, styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]}
              onPress={() => open(webUrl)}
              disabled={!webUrl}
              accessibilityRole="link"
              accessibilityLabel="Remove a set: open on the web"
              accessibilityHint={REMOVE_ON_WEB_TEXT}
              testID="testing-remove-on-web"
            >
              <View style={styles.flex}>
                <Text style={[styles.label, { color: colors.text }]}>Remove a set</Text>
                <Text style={[styles.caption, { color: colors.textSecondary }]}>{REMOVE_ON_WEB_TEXT}</Text>
                <Text style={[styles.link, { color: colors.text }]}>Open on the web</Text>
              </View>
              <ExternalLink size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
          <Text style={[styles.caption, { color: colors.textSecondary }]}>{NO_PASSWORDS_TEXT}</Text>
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  box: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md },
  flex: { flex: 1 },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  title: { ...typeStyles.cardTitle },
  label: { ...typeStyles.label },
  body: { ...typeStyles.body },
  caption: { ...typeStyles.caption },
  link: { ...typeStyles.label, textDecorationLine: 'underline' },
  state: { flex: 0, minHeight: 0, paddingVertical: spacing.lg },
});

export default TestingView;
