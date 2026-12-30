// apps/mobile/src/components/admin/sections/chartAccessRecord/ChartAccessRecordView.tsx
//
// Chart Access Record on the phone (admin parity M6b), the web's section in a phone layout
// (D13): the 24-hour looks running now (end one early, with a reason), the record as cards
// with filters (person, patient, dates with the date picker, what), "Load more", the CSV of
// the filtered record to the share sheet, and how long the record is kept. Read from the
// server only; with no connection each part says so (D6). It names patients, so the dashboard
// holds the screen protection while it is open (D11, utils/patientNameScreens.ts).

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Archive, Download, Eye, Filter, History, Monitor, RefreshCw, Smartphone } from 'lucide-react-native';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import {
  CHART_ACCESS_ACTIONS,
  CHART_ACCESS_ACTION_LABELS,
  CHART_ACCESS_RETENTION_CHOICES,
  lookTimeLeft,
  type ChartAccessAction,
  type ChartAccessRecordRow,
} from '@firstline/shared/care-team';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing } from '../../../../utils/theme';
import {
  PATIENT_FILTER_MIN,
  chartAccessCountText,
  chartAccessFilterCount,
  chartAccessFiltered,
  chartAccessPatientLabel,
  chartAccessPersonLabel,
  chartAccessTime,
  retentionConfirmText,
  retentionLabel,
  type AdminLook,
} from '../../../../utils/admin/chartAccess';
import { dateFromCalendarText, calendarDateText } from '../../../../utils/admin/missionForm';
import { useChartAccessRecordViewModel } from '../../../../viewModels/admin/useChartAccessRecordViewModel';
import { ConfirmDialog, EmptyState, LoadingState } from '../../shared';
import { Badge, type BadgeVariant } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { DatePickerField } from '../../../form/DatePickerField';
import { SingleSelectField } from '../../../form/SelectField';
import { ChoiceRow, LoadMore, OnlineProblem, PartCard, partStyles } from '../notifications/NotificationParts';
import { EndLookSheet } from './EndLookSheet';

const ANY = 'any';

const ACTION_CHOICES: { value: ChartAccessAction | typeof ANY; label: string }[] = [
  { value: ANY, label: 'Anything' },
  ...CHART_ACCESS_ACTIONS.map(a => ({ value: a, label: CHART_ACCESS_ACTION_LABELS[a] })),
];

const RETENTION_CHOICES = CHART_ACCESS_RETENTION_CHOICES.map(c => ({ value: String(c.days), label: c.label }));

function actionVariant(action: ChartAccessAction): BadgeVariant {
  if (action === 'look') return 'default';
  if (action === 'delete' || action === 'look-ended') return 'destructive';
  if (action === 'export') return 'secondary';
  return 'outline';
}

interface Props {
  /** True on a demo server: how long the record is kept is shown, not changed (as on the web). */
  demo?: boolean;
}

export default function ChartAccessRecordView({ demo = false }: Props) {
  const colors = useThemeColors();
  const vm = useChartAccessRecordViewModel();
  const { filters, setFilters } = vm;
  const [ending, setEnding] = useState<AdminLook | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [patientText, setPatientText] = useState('');
  const [askRetention, setAskRetention] = useState<{ days: number; text: string } | null>(null);
  const filtered = chartAccessFiltered(filters);
  const filterCount = chartAccessFilterCount(filters);

  const personOptions = useMemo(
    () => vm.people.map(p => ({ value: p.id, label: chartAccessPersonLabel(p), description: p.email ?? undefined })),
    [vm.people],
  );
  // The person a row's tap chose may not be in the list yet (it comes with the first page).
  const chosenPersonMissing = !!filters.userId && !vm.people.some(p => p.id === filters.userId);

  const applyPatient = () => setFilters({ patient: patientText.trim(), patientId: '' });
  const clearAll = () => {
    setPatientText('');
    vm.clearFilters();
  };

  const chooseRetention = (value: string) => {
    const days = Number(value);
    if (!Number.isFinite(days) || days === vm.retentionDays) return;
    const text = retentionConfirmText(vm.retentionDays, days);
    if (text) setAskRetention({ days, text });
    else void vm.setRetention(days);
  };

  const renderLook = (look: AdminLook) => (
    <View
      key={look.id}
      style={[partStyles.item, { borderColor: colors.border, backgroundColor: colors.background }]}
      testID={`chart-look-${look.id}`}
    >
      <Text style={[partStyles.strong, { color: colors.text }]}>{chartAccessPersonLabel(look.user)}</Text>
      <Text style={[partStyles.small, { color: colors.textSecondary }]}>
        {`${look.patient.displayName} · ${look.patient.id.slice(0, 8)}`}
      </Text>
      <Text style={[partStyles.small, { color: colors.text }]}>{look.reason}</Text>
      <View style={[partStyles.row, styles.between]}>
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>{lookTimeLeft(look.endsAt)}</Text>
        <Button
          variant="outline"
          size="sm"
          onPress={() => setEnding(look)}
          accessibilityLabel={`End the look of ${chartAccessPersonLabel(look.user)} early`}
          testID={`end-look-${look.id}`}
        >
          End early
        </Button>
      </View>
    </View>
  );

  const renderRow = (r: ChartAccessRecordRow) => (
    <View
      key={r.id}
      style={[partStyles.item, { borderColor: colors.border, backgroundColor: colors.background }]}
      testID={`chart-access-row-${r.id}`}
    >
      <View style={[partStyles.row, styles.between]}>
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>{chartAccessTime(r.occurredAt)}</Text>
        <View style={partStyles.row}>
          {r.source === 'phone' ? (
            <Smartphone size={14} color={colors.textSecondary} />
          ) : (
            <Monitor size={14} color={colors.textSecondary} />
          )}
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>
            {r.source === 'phone' ? 'Phone' : 'Web'}
          </Text>
        </View>
      </View>
      <TouchableOpacity
        onPress={() => setFilters({ userId: r.user.id })}
        accessibilityRole="button"
        accessibilityHint="Shows only this person"
      >
        <Text style={[partStyles.strong, { color: colors.text }]}>{chartAccessPersonLabel(r.user)}</Text>
        {r.user.name && r.user.email ? (
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>{r.user.email}</Text>
        ) : null}
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => {
          setPatientText('');
          setFilters({ patientId: r.patient.id, patient: '' });
        }}
        accessibilityRole="button"
        accessibilityHint="Shows only this patient"
      >
        <Text style={[partStyles.body, { color: colors.text }]}>
          {chartAccessPatientLabel(r)}
          <Text style={{ color: colors.textSecondary }}>{`  ${r.patient.id.slice(0, 8)}`}</Text>
        </Text>
      </TouchableOpacity>
      <View style={styles.badgeRow}>
        <Badge variant={actionVariant(r.action)}>{CHART_ACCESS_ACTION_LABELS[r.action] ?? r.action}</Badge>
      </View>
      {r.reason ? (
        <Text style={[partStyles.small, { color: colors.textSecondary }]}>{`Reason: ${r.reason}`}</Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container} testID="admin-chart-access-record">
      <Text style={[partStyles.small, styles.intro, { color: colors.textSecondary }]}>
        Every chart opened on the web or in the phone app, every export, and every 24-hour look (with
        the reason given). Phones send their opens when they are online. The record can't be changed.
      </Text>

      {/* 24-hour looks running now */}
      <PartCard
        title="24-hour looks running now"
        icon={Eye}
        right={
          <Button
            variant="ghost"
            size="icon-sm"
            icon={RefreshCw}
            accessibilityLabel="Refresh the 24-hour looks"
            onPress={() => void vm.reloadLooks()}
          />
        }
      >
        {vm.looksLoading && vm.looks.length === 0 && !vm.looksError ? (
          <LoadingState message="Loading looks..." size="small" />
        ) : vm.looksError && vm.looks.length === 0 ? (
          <OnlineProblem
            error={vm.looksError.message}
            offline={vm.looksError.offline}
            onRetry={() => void vm.reloadLooks()}
          />
        ) : vm.looks.length === 0 ? (
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>
            Nobody is looking at a chart outside their care team right now.
          </Text>
        ) : (
          <View style={partStyles.list}>
            {vm.looks.map(renderLook)}
            {vm.looksError ? <OnlineProblem error={vm.looksError.message} offline={vm.looksError.offline} /> : null}
          </View>
        )}
      </PartCard>

      {/* The record */}
      <PartCard
        title="The record"
        icon={History}
        right={
          <Button
            variant="ghost"
            size="icon-sm"
            icon={RefreshCw}
            accessibilityLabel="Refresh the record"
            onPress={() => void vm.reload()}
          />
        }
      >
        <View style={[partStyles.row, styles.wrap]}>
          <Button
            variant="outline"
            size="sm"
            leftIcon={Filter}
            onPress={() => setShowFilters(v => !v)}
            accessibilityLabel={showFilters ? 'Hide filters' : 'Show filters'}
            testID="chart-access-filters"
          >
            {filterCount > 0 ? `Filters (${filterCount})` : 'Filters'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={Download}
            loading={vm.exporting}
            onPress={() => void vm.exportCsv()}
            testID="chart-access-export"
          >
            Export CSV
          </Button>
          {filtered ? (
            <Button variant="ghost" size="sm" onPress={clearAll} testID="chart-access-clear">
              Clear
            </Button>
          ) : null}
        </View>
        {vm.exportError ? (
          <Text style={[partStyles.small, { color: colors.error }]} accessibilityRole="alert">
            {vm.exportError}
          </Text>
        ) : null}

        {showFilters ? (
          <View style={styles.filters}>
            <SingleSelectField
              label="Person"
              placeholder={chosenPersonMissing ? `Account ${filters.userId.slice(0, 8)}` : 'Everyone'}
              options={personOptions}
              value={filters.userId || null}
              onChange={v => setFilters({ userId: v })}
              searchable
              containerStyle={styles.field}
            />
            <View>
              <Text style={[partStyles.label, { color: colors.text }]}>Patient name</Text>
              <View style={partStyles.row}>
                <TextInput
                  style={[
                    partStyles.input,
                    styles.grow,
                    { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border },
                  ]}
                  value={patientText}
                  onChangeText={setPatientText}
                  onSubmitEditing={applyPatient}
                  returnKeyType="search"
                  placeholder={filters.patientId ? `Patient ${filters.patientId.slice(0, 8)}` : 'Any patient'}
                  placeholderTextColor={colors.placeholder}
                  autoCorrect={false}
                  accessibilityLabel="Patient name"
                  testID="chart-access-patient"
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={patientText.trim().length > 0 && patientText.trim().length < PATIENT_FILTER_MIN}
                  onPress={applyPatient}
                >
                  Apply
                </Button>
              </View>
            </View>
            {/* Stacked on a phone: a picker field needs the whole width (D13). */}
            <DatePickerField
              label="From"
              value={dateFromCalendarText(filters.from)}
              maximumDate={dateFromCalendarText(filters.to) ?? undefined}
              onChange={d => setFilters({ from: calendarDateText(d) })}
              onClear={() => setFilters({ from: '' })}
            />
            <DatePickerField
              label="To"
              value={dateFromCalendarText(filters.to)}
              minimumDate={dateFromCalendarText(filters.from) ?? undefined}
              onChange={d => setFilters({ to: calendarDateText(d) })}
              onClear={() => setFilters({ to: '' })}
            />
            <ChoiceRow
              label="What"
              choices={ACTION_CHOICES}
              value={filters.action || ANY}
              onChange={v => setFilters({ action: v === ANY ? '' : (v as ChartAccessAction) })}
            />
          </View>
        ) : null}

        {vm.isLoading ? (
          <LoadingState message="Loading the record..." size="small" />
        ) : vm.error && vm.rows.length === 0 ? (
          <OnlineProblem error={vm.error.message} offline={vm.error.offline} onRetry={() => void vm.reload()} />
        ) : vm.rows.length === 0 ? (
          <EmptyState
            icon={History}
            title={filtered ? 'Nothing matches these filters.' : 'No chart has been opened since the record started.'}
            style={styles.empty}
          />
        ) : (
          <View style={partStyles.list}>
            <Text style={[partStyles.small, { color: colors.textSecondary }]}>
              {chartAccessCountText(vm.rows.length, vm.total)}
            </Text>
            {vm.rows.map(renderRow)}
            {vm.error ? <OnlineProblem error={vm.error.message} offline={vm.error.offline} /> : null}
            {vm.hasMore ? <LoadMore loading={vm.isLoadingMore} onPress={() => void vm.loadMore()} /> : null}
          </View>
        )}
      </PartCard>

      {/* Retention */}
      <PartCard
        title="Keep the record for"
        icon={Archive}
        note="Older entries are removed for good once a day."
      >
        {vm.retentionDays === null ? (
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>
            {vm.isLoading ? 'Loading…' : 'Shown once the record has been read.'}
          </Text>
        ) : demo ? (
          <Text style={[partStyles.body, { color: colors.text }]}>
            {`${retentionLabel(vm.retentionDays)}. ${DEMO_BLOCKED_MESSAGE}: shown, not changed.`}
          </Text>
        ) : (
          <ChoiceRow
            label="How long the record is kept"
            choices={RETENTION_CHOICES}
            value={String(vm.retentionDays)}
            onChange={chooseRetention}
          />
        )}
        {vm.savingRetention ? (
          <Text style={[partStyles.small, { color: colors.textSecondary }]}>Saving…</Text>
        ) : vm.retentionNotice ? (
          <Text
            style={[
              partStyles.small,
              { color: vm.retentionNotice.kind === 'error' ? colors.error : colors.textSecondary },
            ]}
            accessibilityRole={vm.retentionNotice.kind === 'error' ? 'alert' : undefined}
          >
            {vm.retentionNotice.text}
          </Text>
        ) : null}
      </PartCard>

      <EndLookSheet
        look={ending}
        ending={!!ending && vm.endingLookId === ending.id}
        onClose={() => setEnding(null)}
        onEnd={vm.endLook}
      />
      <ConfirmDialog
        visible={!!askRetention}
        title="Keep the record for less time?"
        message={askRetention?.text ?? ''}
        variant="danger"
        confirmLabel="Save"
        loading={vm.savingRetention}
        onCancel={() => setAskRetention(null)}
        onConfirm={() => {
          const days = askRetention?.days;
          setAskRetention(null);
          if (days) void vm.setRetention(days);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingBottom: spacing.base },
  intro: { paddingHorizontal: spacing.base, marginBottom: spacing.md },
  between: { justifyContent: 'space-between' },
  wrap: { flexWrap: 'wrap' },
  grow: { flex: 1 },
  filters: { gap: spacing.md },
  field: { marginBottom: 0 },
  badgeRow: { flexDirection: 'row' },
  empty: { flex: 0, minHeight: 0, paddingVertical: spacing.lg },
});
