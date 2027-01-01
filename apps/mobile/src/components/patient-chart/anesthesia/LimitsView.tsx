// apps/mobile/src/components/patient-chart/anesthesia/LimitsView.tsx
// "Local anesthetic limits": the organization's setting for the limit check (plan D22), chosen
// by an admin for everyone (admin dashboard, Beta features).
// The check is OFF until a table is chosen. Two published tables are offered, each
// with its numbers and its source side by side, and a third the team types itself. The two
// published tables disagree, and the screen says so: choosing is a clinical decision.
//
// Nothing is saved by tapping a choice. The admin's Save is off until something other than the
// choice in use is picked (and, for our own table, a row is complete), then asks once more with
// the table's source in view; the rules are in @firstline/shared/anesthesia (limitChoiceSave.ts).
//
// Every number shown here comes from @firstline/shared/anesthesia (localAnestheticLimits.ts), which names the
// source of each and is pinned by a test. Nothing on this screen suggests a dose.
import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { borderRadius, spacing, typography } from '../../../utils/theme';
import {
  CHECK_NOT_ADVICE,
  DEFAULT_LIMIT_SETTINGS,
  LIMITS_DIFFER,
  PUBLISHED_TABLES,
  emptyOwnRow,
  limitChoiceConfirm,
  limitChoiceProblem,
  readOwnRows,
  rowText,
  type LimitSettings,
  type LimitTable,
  type LimitTableId,
  type OwnRowDraft,
} from '@firstline/shared/anesthesia';
import { LimitInfoSheet } from './LimitCheck';
import { BigButton, Notes, Panel } from './parts';
import { t } from '@firstline/shared/i18n';
import { keepTyping } from '../../../i18n/typedNumbers';
import { OWN_NUMBER_FIELDS, strictLimitSettings } from '../../../utils/anesthesia/strictLimits';

type Colors = ReturnType<typeof useThemeColors>;

const Choice: React.FC<{
  selected: boolean;
  title: string;
  onPress: () => void;
  children?: React.ReactNode;
  colors: Colors;
}> = ({ selected, title, onPress, children, colors }) => (
  <TouchableOpacity
    onPress={onPress}
    style={[
      styles.choice,
      { borderColor: selected ? colors.text : colors.borderStrong, backgroundColor: colors.surface },
      selected && styles.choiceSelected,
    ]}
    accessibilityRole="radio"
    accessibilityState={{ selected }}
    accessibilityLabel={`Table: ${title}`}
  >
    <View style={styles.choiceHead}>
      <View style={[styles.radio, { borderColor: colors.text }]}>
        {selected ? <View style={[styles.radioDot, { backgroundColor: colors.text }]} /> : null}
      </View>
      <Text style={[styles.choiceTitle, { color: colors.text }]}>{title}</Text>
    </View>
    {children}
  </TouchableOpacity>
);

const PublishedTable: React.FC<{ table: LimitTable; colors: Colors }> = ({ table, colors }) => (
  <View style={styles.tableBody}>
    {table.rows.flatMap(rowText).map((line) => (
      <Text key={line} style={[styles.number, { color: colors.text }]}>{line}</Text>
    ))}
    <Text style={[styles.source, { color: colors.textSecondary }]}>{`Source: ${table.source}`}</Text>
    {table.sourceUrl ? (
      <Text style={[styles.source, { color: colors.textSecondary }]} selectable>{table.sourceUrl}</Text>
    ) : null}
    {table.notes.map((note) => (
      <Text key={note} style={[styles.source, { color: colors.textSecondary }]}>{note}</Text>
    ))}
  </View>
);

export const LimitsView: React.FC<{
  settings: LimitSettings;
  onChange: (next: LimitSettings) => void;
  onClose: () => void;
  /**
   * With a save: the choice is a draft until an admin saves it for the whole organization.
   * Tapping a choice never saves. Save opens one more question that shows the table's source,
   * and only its answer calls this.
   */
  onSave?: () => void;
  /** The choice saved for the organization. A draft that equals it is not saved again. */
  inUse?: LimitSettings;
  saving?: boolean;
  /** Why the server refused the choice. */
  saveError?: string | null;
}> = ({ settings, onChange, onClose, onSave, inUse = DEFAULT_LIMIT_SETTINGS, saving = false, saveError = null }) => {
  const colors = useThemeColors();
  const [showInfo, setShowInfo] = useState(false);
  const [confirming, setConfirming] = useState(false);
  // Typed numbers read strictly before anything else (utils/anesthesia/strictLimits.ts).
  const strict = strictLimitSettings(settings);
  const own = readOwnRows(strict.ok ? strict.settings.ownRows : settings.ownRows);
  // True once a choice was tapped or a row typed. The form is drawn anew when it comes back from
  // the question before saving, and Android's Back must still ask there before dropping that.
  const worked = useRef(false);
  const change = (next: LimitSettings) => {
    worked.current = true;
    onChange(next);
  };
  const choose = (tableId: LimitTableId | null) => change({ ...settings, tableId });
  const setRow = (index: number, patch: Partial<OwnRowDraft>) =>
    change({ ...settings, ownRows: settings.ownRows.map((r, i) => (i === index ? { ...r, ...patch } : r)) });
  const input = [styles.input, { color: colors.text, borderColor: colors.borderStrong, backgroundColor: colors.background }];
  const chosen = settings.tableId === null ? null : (PUBLISHED_TABLES.find((t) => t.id === settings.tableId) ?? null);
  // Why this draft can't be saved: nothing was chosen, or our own table has no complete row.
  const problem = onSave ? (strict.ok ? limitChoiceProblem(strict.settings, inUse) : strict.error) : null;

  if (onSave && confirming && !problem && strict.ok) {
    const asked = limitChoiceConfirm(strict.settings);
    // "Go back" sits where Save was and the button that saves is up in the body, under what it
    // asks about: a second tap on the same spot can't save.
    return (
      <Panel
        title="Save for the organization"
        onClose={() => setConfirming(false)}
        // Android's Back only steps back to the choices, where everything typed is kept.
        backOnlyStepsBack
        testID="anesthesia-limits-confirm"
        footer={
          <>
            <Notes lines={saveError ? [saveError] : []} tone="error" />
            <BigButton
              label="Go back"
              variant="outline"
              onPress={() => setConfirming(false)}
              disabled={saving}
              testID="anesthesia-limits-confirm-back"
            />
          </>
        }
      >
        <Text style={[styles.lead, { color: colors.text }]}>{asked.title}</Text>
        {asked.lines.map((line, i) => (
          <Text key={line} style={[i === 0 ? styles.confirmName : styles.body, { color: i === 0 ? colors.text : colors.textSecondary }]} selectable={i > 0}>
            {line}
          </Text>
        ))}
        <Text style={[styles.body, { color: colors.text }]}>{CHECK_NOT_ADVICE}</Text>
        <BigButton
          label={saving ? 'Saving…' : asked.yes}
          onPress={onSave}
          disabled={saving}
          style={styles.confirmYes}
          testID="anesthesia-limits-confirm-yes"
        />
      </Panel>
    );
  }

  return (
    <>
      <Panel
        title="Local anesthetic limits"
        onClose={onClose}
        startsTouched={worked.current}
        testID="anesthesia-limits-view"
        footer={
          <>
            <Notes lines={saveError ? [saveError] : []} tone="error" />
            {onSave ? (
              <>
                {problem ? (
                  <Text style={[styles.body, { color: colors.text }]} testID="anesthesia-limits-problem">{problem}</Text>
                ) : null}
                <BigButton
                  label="Save for the organization"
                  onPress={() => setConfirming(true)}
                  disabled={saving || problem !== null}
                  testID="anesthesia-limits-save"
                />
              </>
            ) : null}
            <BigButton label="About the limit check" variant="outline" compact={!!onSave} onPress={() => setShowInfo(true)} />
          </>
        }
      >
        <Text style={[styles.lead, { color: colors.text }]} testID="anesthesia-limits-differ">{LIMITS_DIFFER}</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          {`With a table chosen, a dose of a drug in that table shows its share of the limit. ${CHECK_NOT_ADVICE}`}
        </Text>

        <Choice selected={settings.tableId === null} title="Off: no limit check" onPress={() => choose(null)} colors={colors} />

        {PUBLISHED_TABLES.map((table) => (
          <Choice
            key={table.id}
            selected={settings.tableId === table.id}
            title={table.name}
            onPress={() => choose(table.id)}
            colors={colors}
          >
            <PublishedTable table={table} colors={colors} />
          </Choice>
        ))}

        <Choice selected={settings.tableId === 'own'} title="Our own table" onPress={() => choose('own')} colors={colors}>
          <Text style={[styles.source, { color: colors.textSecondary }]}>
            Rows your team types. Source: your own protocol; write down where each number comes from.
          </Text>
        </Choice>

        {settings.tableId === 'own' ? (
          <View style={styles.ownRows} testID="anesthesia-limits-own">
            {settings.ownRows.map((row, index) => (
              <View key={index} style={[styles.ownRow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Text style={[styles.fieldLabel, { color: colors.text }]}>Drug</Text>
                <TextInput
                  style={input}
                  value={row.name}
                  onChangeText={(t) => setRow(index, { name: t })}
                  accessibilityLabel={t('Row {row}: drug', { row: index + 1 })}
                  autoCorrect={false}
                />
                {OWN_NUMBER_FIELDS.map((f) => (
                  <View key={f.key}>
                    <Text style={[styles.fieldLabel, { color: colors.text }]}>{t(f.label)}</Text>
                    <TextInput
                      style={input}
                      value={row[f.key]}
                      onChangeText={(typed) => setRow(index, { [f.key]: keepTyping(typed) })}
                      keyboardType="decimal-pad"
                      accessibilityLabel={t('Row {row}: {field}', { row: index + 1, field: t(f.label) })}
                    />
                  </View>
                ))}
                <BigButton
                  label="Remove this row"
                  variant="ghost"
                  compact
                  onPress={() => change({ ...settings, ownRows: settings.ownRows.filter((_, i) => i !== index) })}
                />
              </View>
            ))}
            <BigButton
              label="Add a row"
              variant="outline"
              compact
              onPress={() => change({ ...settings, ownRows: [...settings.ownRows, emptyOwnRow()] })}
            />
            <Notes lines={strict.ok ? own.errors : [strict.error, ...own.errors]} />
            {own.rows.length === 0 ? (
              <Text style={[styles.body, { color: colors.text }]}>
                The check stays off until the table has at least one complete row.
              </Text>
            ) : (
              <Text style={[styles.body, { color: colors.text }]}>
                {t('In use: {rows}.', { rows: own.rows.flatMap(rowText).join('; ') })}
              </Text>
            )}
          </View>
        ) : null}
      </Panel>
      <LimitInfoSheet
        visible={showInfo}
        onClose={() => setShowInfo(false)}
        table={settings.tableId === 'own' && own.rows.length > 0
          ? { id: 'own', name: 'Our own table', source: 'Typed by an admin of your organization.', sourceUrl: null, notes: [], rows: own.rows }
          : chosen}
      />
    </>
  );
};

const styles = StyleSheet.create({
  lead: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.bold,
    marginTop: spacing.md,
  },
  body: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    marginTop: spacing.xs,
  },
  confirmName: {
    fontSize: typography.fontSize.lg,
    lineHeight: Math.round(typography.fontSize.lg * 1.25),
    fontWeight: typography.fontWeight.semibold,
    marginTop: spacing.md,
  },
  confirmYes: {
    marginTop: spacing.xl,
  },
  choice: {
    borderWidth: 1.5,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.sm,
    minHeight: 56,
    justifyContent: 'center',
  },
  choiceSelected: {
    borderWidth: 3,
  },
  choiceHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  choiceTitle: {
    flex: 1,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
  },
  tableBody: {
    gap: 2,
  },
  number: {
    fontSize: typography.fontSize.md,
    lineHeight: Math.round(typography.fontSize.md * 1.25),
    fontVariant: ['tabular-nums'],
  },
  source: {
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
    marginTop: 2,
  },
  ownRows: {
    gap: spacing.md,
    marginTop: spacing.md,
  },
  ownRow: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  fieldLabel: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
    marginTop: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: typography.fontSize.md,
    minHeight: 48,
  },
});
