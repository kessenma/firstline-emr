// apps/mobile/src/components/admin/sections/userLogs/UserLogsView.tsx
//
// Edit and Call Logs (admin parity M1b): every person's profile changes and every staff
// call, 25 to a page with Previous and Next. The web shows the same two lists inside Existing
// Clinicians & Triage (existing-users/UserEditLogsView.tsx, CallLogsView.tsx); on the phone
// they are one row of their own with two tabs, and each entry is a card (D13).

import React, { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { History, Phone, PhoneMissed, Search, X } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { useAuth } from '../../../../contexts/AuthContext';
import { spacing, typography, borderRadius } from '../../../../utils/theme';
import { Button } from '../../../ui/Button';
import { useUserLogsViewModel, type UserLogsTab } from '../../../../viewModels/admin/useUserLogsViewModel';
import {
  callLogRow,
  editLogRows,
  filterCalls,
  pageLine,
} from '../../../../utils/admin/userSections';
import type { CallLogStatusFilter, OffsetPagination } from '../../../../types/admin';

const TABS: { id: UserLogsTab; label: string }[] = [
  { id: 'edits', label: 'Edit log' },
  { id: 'calls', label: 'Call log' },
];

const CALL_FILTERS: { value: CallLogStatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'completed', label: 'Completed' },
  { value: 'missed', label: 'Missed' },
  { value: 'declined', label: 'Declined' },
];

const formatWhen = (iso: string) => {
  const d = new Date(String(iso).replace(' ', 'T'));
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export default function UserLogsView() {
  const colors = useThemeColors();
  const viewerId = useAuth().user?.id ?? null;
  const vm = useUserLogsViewModel();
  const [callSearch, setCallSearch] = useState('');

  const editRows = useMemo(() => editLogRows(vm.edits.rows, viewerId), [vm.edits.rows, viewerId]);
  const callRows = useMemo(
    () => filterCalls(vm.calls.rows, callSearch).map(callLogRow),
    [vm.calls.rows, callSearch],
  );

  const list = vm.tab === 'edits' ? vm.edits : vm.calls;
  const page = vm.tab === 'edits' ? vm.editPage : vm.callPage;
  const setPage = vm.tab === 'edits' ? vm.setEditPage : vm.setCallPage;

  const renderPager = (p: OffsetPagination, noun: string, plural: string) => (
    <View style={styles.pager}>
      <Button
        variant="outline"
        size="sm"
        onPress={() => setPage(Math.max(1, page - 1))}
        disabled={page <= 1 || list.loading}
      >
        Previous
      </Button>
      <Text style={[styles.pageText, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
        {pageLine(page, p.totalPages, p.total, noun, plural)}
      </Text>
      <Button
        variant="outline"
        size="sm"
        onPress={() => setPage(page + 1)}
        disabled={page >= p.totalPages || list.loading}
      >
        Next
      </Button>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Tabs */}
      <View style={[styles.tabs, { backgroundColor: colors.backgroundSecondary }]} accessibilityRole="tablist">
        {TABS.map(t => {
          const active = vm.tab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              style={[styles.tab, active && { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => vm.setTab(t.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              {t.id === 'edits' ? (
                <History size={16} color={active ? colors.text : colors.textSecondary} />
              ) : (
                <Phone size={16} color={active ? colors.text : colors.textSecondary} />
              )}
              <Text style={[styles.tabText, { color: active ? colors.text : colors.textSecondary }]}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {vm.tab === 'calls' && (
        <View style={styles.callTools}>
          <View style={styles.chips}>
            {CALL_FILTERS.map(f => {
              const active = vm.callStatus === f.value;
              return (
                <TouchableOpacity
                  key={f.value}
                  onPress={() => vm.setCallStatus(f.value)}
                  style={[
                    styles.chip,
                    { borderColor: active ? colors.primary : colors.border },
                    active && { backgroundColor: colors.primary },
                  ]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: active }}
                >
                  <Text style={[styles.chipText, { color: active ? colors.primaryForeground : colors.text }]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Search size={16} color={colors.textSecondary} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              value={callSearch}
              onChangeText={setCallSearch}
              placeholder="Name or email on this page"
              placeholderTextColor={colors.placeholder}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {callSearch.length > 0 ? (
              <TouchableOpacity onPress={() => setCallSearch('')} accessibilityLabel="Clear search">
                <X size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      )}

      {list.loading && !list.loaded ? (
        <ActivityIndicator color={colors.primary} style={styles.spinner} />
      ) : null}

      {list.error ? (
        <View style={styles.errorBox}>
          <Text style={[styles.errorText, { color: colors.error }]}>{list.error}</Text>
          <Button variant="outline" size="sm" onPress={() => void vm.reload()}>
            Try again
          </Button>
        </View>
      ) : null}

      {vm.tab === 'edits' && vm.edits.loaded && !vm.edits.error && (
        <>
          {editRows.length === 0 ? (
            <Text style={[styles.muted, { color: colors.textSecondary }]}>No profile changes yet.</Text>
          ) : (
            editRows.map(row => (
              <View key={row.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>{row.who}</Text>
                <Text style={[styles.when, { color: colors.textSecondary }]}>{row.when}</Text>
                {row.lines.map((line, i) => (
                  <Text key={i} style={[styles.line, { color: colors.text }]}>
                    {line}
                  </Text>
                ))}
              </View>
            ))
          )}
          {renderPager(vm.edits.pagination, 'entry', 'entries')}
        </>
      )}

      {vm.tab === 'calls' && vm.calls.loaded && !vm.calls.error && (
        <>
          {callRows.length === 0 ? (
            <Text style={[styles.muted, { color: colors.textSecondary }]}>
              {callSearch || vm.callStatus !== 'all' ? 'No calls match.' : 'No staff calls yet.'}
            </Text>
          ) : (
            callRows.map(row => (
              <View key={row.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={styles.callHead}>
                  {row.attention ? (
                    <PhoneMissed size={16} color={colors.error} />
                  ) : (
                    <Phone size={16} color={colors.textSecondary} />
                  )}
                  <Text style={[styles.cardTitle, styles.callPeople, { color: colors.text }]}>{row.people}</Text>
                </View>
                <Text style={[styles.when, { color: colors.textSecondary }]}>{formatWhen(row.startedAt)}</Text>
                <Text style={[styles.line, { color: colors.text }]}>{row.detail}</Text>
                <Text
                  style={[styles.status, { color: row.attention ? colors.error : colors.textSecondary }]}
                >
                  {row.status}
                </Text>
              </View>
            ))
          )}
          {renderPager(vm.calls.pagination, 'call', 'calls')}
        </>
      )}

      {list.loading && list.loaded ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}
    </View>
  );
}

const xs = typography.fontSize.xs;
const sm = typography.fontSize.sm;
const base = typography.fontSize.base;

const styles = StyleSheet.create({
  container: {
    padding: spacing.base,
    gap: spacing.sm,
  },
  tabs: {
    flexDirection: 'row',
    borderRadius: borderRadius.lg,
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 40,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabText: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  callTools: {
    gap: spacing.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 36,
    justifyContent: 'center',
    borderRadius: borderRadius.full,
    borderWidth: 1,
  },
  chipText: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
  },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    fontSize: base,
    paddingVertical: spacing.sm,
  },
  spinner: {
    paddingVertical: spacing.md,
  },
  errorBox: {
    gap: spacing.xs,
    alignItems: 'flex-start',
  },
  errorText: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
  },
  muted: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
    paddingVertical: spacing.sm,
  },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: 2,
  },
  cardTitle: {
    fontSize: base,
    lineHeight: Math.round(base * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  callHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  callPeople: {
    flex: 1,
  },
  when: {
    fontSize: xs,
    lineHeight: Math.round(xs * 1.25),
  },
  line: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
  },
  status: {
    fontSize: sm,
    lineHeight: Math.round(sm * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  pager: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  pageText: {
    flex: 1,
    textAlign: 'center',
    fontSize: xs,
    lineHeight: Math.round(xs * 1.25),
  },
});
