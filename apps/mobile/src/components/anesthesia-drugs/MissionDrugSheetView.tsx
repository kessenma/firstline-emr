// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/components/anesthesia-drugs/MissionDrugSheetView.tsx
// A mission's drugs sheet as the phone draws it (docs/features/anesthesia/drugs-on-a-mission,
// phase DR3). This file holds no state and asks nobody anything: hooks/useMissionDrugSheet.ts
// reads, saves and hands the result here, so every state can be drawn in a test.
//
// The web page's rows as a list, with the web's words in the web's order (utils/drugSheet/
// words.ts): the drug, what is on site, what is needed, the note. It shows what people typed.
// The one thing worked out is the shared `shortBy` line, in plain type. Rows keep the order
// the query gave (by name); nothing is coloured, marked or ordered by a value or by its age,
// and every value carries who typed it and how long ago.
//
// The Change button is drawn where the hook's door says a keeper may act. One scrolling
// column; nothing is fixed to the screen. With the record switched off this draws nothing.
import React from 'react';
import { Alert, StyleSheet, TextInput, View } from 'react-native';
import {
  DRUG_SHEET_LIMITS,
  ON_SITE_VALUES,
  SHEET_FILTERS,
  SHEET_KEEPERS_WORDS,
  SHEET_READ_ONLY,
  SHEET_UNITS,
  SHEET_UNITS_NOTE,
  type OnSite,
} from '@firstline/shared/anesthesia';
import { t } from '@firstline/shared/i18n';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import type { MissionDrugSheetOnPhone } from '../../hooks/useMissionDrugSheet';
import { latinTyping } from '../../i18n/typedDigits';
import { typeStyles } from '../../theme/typography';
import { said } from '../../utils/anesthesia/reader';
import type { SheetDraft } from '../../utils/drugSheet/form';
import type { SheetRowOnPhone } from '../../utils/drugSheet/rows';
import {
  changeWords,
  filterWord,
  onSiteWord,
  questionWords,
  rowPartWords,
  rowStampWords,
  saidNoteLines,
  shortByWords,
} from '../../utils/drugSheet/words';
import { borderRadius, spacing } from '../../utils/theme';
import { Block, Note, Rule } from '../anesthesia-settings/parts';
import { KeyboardForm } from '../patient-chart/anesthesia/KeyboardForm';
import { ChoiceChips, Notes } from '../patient-chart/anesthesia/parts';
import { Button } from '../ui/Button';
import { Text } from '../ui/Text';

type Sheet = MissionDrugSheetOnPhone;

/** A caption over a value, then the value, then who typed it and how long ago. */
function Part({ label, value, stamp, testID }: { label: string; value: string; stamp: string | null; testID: string }) {
  return (
    <View style={styles.part} testID={testID}>
      <Text role="label" color="secondary">
        {label}
      </Text>
      <Text role="reading">{value}</Text>
      {stamp ? (
        <Text role="label" color="secondary" testID={`${testID}-stamp`}>
          {stamp}
        </Text>
      ) : null}
    </View>
  );
}

function RowForm({ sheet, draft }: { sheet: Sheet; draft: SheetDraft }) {
  const colors = useThemeColors();
  const { on, problems } = sheet;
  const field = [styles.field, { borderColor: colors.borderStrong, color: colors.text, backgroundColor: colors.background }];
  // A change that would take a typed number away is asked about first; "Cancel" leaves the form as it was.
  const change = (patch: Partial<SheetDraft>) => {
    const question = on.change(patch);
    if (!question) return;
    Alert.alert(questionWords(question), undefined, [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('OK'), onPress: () => void on.change(patch, true) },
    ]);
  };
  return (
    <View style={[styles.form, { borderColor: colors.borderStrong, backgroundColor: colors.background }]} testID={`drug-sheet-form-${draft.rowId}`}>
      <View style={styles.part}>
        <Text role="label">{t('Count unit of this row, for a number')}</Text>
        <TextInput
          value={draft.amountUnit}
          onChangeText={(text) => change({ amountUnit: text })}
          maxLength={DRUG_SHEET_LIMITS.amountUnit}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t('Count unit of this row, for a number')}
          style={field}
          testID="drug-sheet-unit"
        />
        <ChoiceChips
          options={SHEET_UNITS.map((unit) => ({ value: unit, label: unit }))}
          value={SHEET_UNITS.find((unit) => unit === draft.amountUnit) ?? ''}
          onChange={(unit) => change({ amountUnit: unit })}
        />
        <Text role="label" color="secondary">
          {t('Pick one or type a word of your own. Both numbers of the row are in this unit. Leave it empty for a row without numbers.')}
        </Text>
        <Text role="label" color="secondary" testID="drug-sheet-units-draft">
          {t('The list of units: {note}.', { note: SHEET_UNITS_NOTE })}
        </Text>
      </View>
      <Rule />
      <View style={styles.part}>
        <Text role="bodyStrong">{t('On site')}</Text>
        <ChoiceChips<OnSite>
          options={ON_SITE_VALUES.map((value) => ({ value, label: onSiteWord(value) }))}
          value={draft.onSite}
          onChange={(value) => change({ onSite: value })}
          labelPrefix={t('On site')}
        />
        <Text role="label">{t('How many are on site, as a whole number (leave empty for none)')}</Text>
        <TextInput
          value={draft.amount}
          onChangeText={(text) => change({ amount: latinTyping(text) })}
          keyboardType="number-pad"
          accessibilityLabel={t('How many are on site, as a whole number (leave empty for none)')}
          style={[field, styles.number]}
          testID="drug-sheet-number-on-site"
        />
        <Text role="label">{t('A short note on what is on site')}</Text>
        <TextInput
          value={draft.amountNote}
          onChangeText={(text) => change({ amountNote: text })}
          maxLength={DRUG_SHEET_LIMITS.amountNote}
          accessibilityLabel={t('A short note on what is on site')}
          style={field}
          testID="drug-sheet-note-on-site"
        />
      </View>
      <Rule />
      <View style={styles.part}>
        <Text role="bodyStrong">{t('Needed on this mission')}</Text>
        <ChoiceChips<'yes' | 'no'>
          options={[
            { value: 'yes', label: t('Needed') },
            { value: 'no', label: t('Not needed') },
          ]}
          value={draft.needed ? 'yes' : 'no'}
          onChange={(value) => change({ needed: value === 'yes' })}
        />
        <Text role="label">{t('How many are needed, as a whole number (leave empty for none)')}</Text>
        <TextInput
          value={draft.neededAmount}
          onChangeText={(text) => change({ neededAmount: latinTyping(text) })}
          keyboardType="number-pad"
          accessibilityLabel={t('How many are needed, as a whole number (leave empty for none)')}
          style={[field, styles.number]}
          testID="drug-sheet-number-needed"
        />
        <Text role="label">{t('A short note on what is needed')}</Text>
        <TextInput
          value={draft.neededNote}
          onChangeText={(text) => change({ neededNote: text })}
          maxLength={DRUG_SHEET_LIMITS.neededNote}
          accessibilityLabel={t('A short note on what is needed')}
          style={field}
          testID="drug-sheet-note-needed"
        />
      </View>
      <Rule />
      <View style={styles.part}>
        <Text role="label">{t('Note for this row')}</Text>
        <TextInput
          value={draft.note}
          onChangeText={(text) => change({ note: text })}
          maxLength={DRUG_SHEET_LIMITS.note}
          accessibilityLabel={t('Note for this row')}
          style={field}
          testID="drug-sheet-note"
        />
      </View>
      <Notes lines={problems.map(said)} tone="error" testID="drug-sheet-problems" />
      <View style={styles.buttons}>
        <Button variant="primary" onPress={on.save} testID="drug-sheet-save">
          {t('Save')}
        </Button>
        <Button variant="outline" onPress={on.cancel} testID="drug-sheet-cancel">
          {t('Cancel')}
        </Button>
      </View>
    </View>
  );
}

function SheetRow({ sheet, row }: { sheet: Sheet; row: SheetRowOnPhone }) {
  const colors = useThemeColors();
  const { draft, now, on, doors } = sheet;
  const editing = draft?.rowId === row.id;
  const shortLine = shortByWords(row, now);
  return (
    <View style={[styles.row, { borderTopColor: colors.border }]} testID={`drug-sheet-row-${row.id}`}>
      <View style={styles.part}>
        <Text role="bodyStrong">{row.strength ? `${row.name} ${row.strength}` : row.name}</Text>
        {row.listState === 'typed' ? (
          <Text role="label" color="secondary">
            {t('A typed name, not from the drug list')}
          </Text>
        ) : null}
        {row.listState === 'not_in_list' ? (
          <Text role="label" color="secondary">
            {t('Not in the drug list any more')}
          </Text>
        ) : null}
      </View>
      <Part label={t('On site')} value={rowPartWords(row, 'on_site')} stamp={rowStampWords(row, 'on_site', now)} testID={`drug-sheet-on-site-${row.id}`} />
      <Part label={t('Needed')} value={rowPartWords(row, 'needed')} stamp={rowStampWords(row, 'needed', now)} testID={`drug-sheet-needed-${row.id}`} />
      {shortLine ? (
        <Text role="reading" testID={`drug-sheet-short-${row.id}`}>
          {shortLine}
        </Text>
      ) : null}
      <View style={styles.part}>
        <Text role="label" color="secondary">
          {t('Note')}
        </Text>
        <Text role="reading" color={row.note ? 'default' : 'secondary'}>
          {row.note ?? '—'}
        </Text>
      </View>
      {row.waiting.length > 0 ? (
        <Text role="label" color="secondary" testID={`drug-sheet-waiting-${row.id}`}>
          {t('Waiting to sync')}
        </Text>
      ) : null}
      {row.clashes.length > 0 ? (
        <View
          style={[styles.clashes, { borderColor: colors.border }]}
          accessibilityLabel={t('Changed by two people in the last day')}
          testID={`drug-sheet-clashes-${row.id}`}
        >
          <Text role="label" color="secondary">
            {t('Changed by two people in the last day')}
          </Text>
          {row.clashes.map((change) => {
            const words = changeWords(change, now);
            return (
              <View key={change.id} style={styles.part} testID={`drug-sheet-clash-${change.id}`}>
                <Text role="reading">{words.head}</Text>
                {words.was ? (
                  <Text role="label" color="secondary">
                    {words.was}
                  </Text>
                ) : null}
                {words.stamp ? (
                  <Text role="label" color="secondary">
                    {words.stamp}
                  </Text>
                ) : null}
                {words.clock ? (
                  <Text role="label" color="secondary">
                    {words.clock}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {row.said.map((note) => (
        <Note key={note.id} alert testID={`drug-sheet-said-${note.id}`}>
          {saidNoteLines(note).map((line, i) => (
            <Text key={i} role="reading">
              {line}
            </Text>
          ))}
          <Button variant="outline" onPress={() => on.dismiss(note.id)} style={styles.start} testID={`drug-sheet-dismiss-${note.id}`}>
            {t('Dismiss')}
          </Button>
        </Note>
      ))}
      {doors.keep && !editing ? (
        <Button
          variant="outline"
          onPress={() => on.edit(row.id)}
          accessibilityLabel={t('Change {name}', { name: row.name })}
          style={styles.start}
          testID={`drug-sheet-change-${row.id}`}
        >
          {t('Change')}
        </Button>
      ) : null}
      {doors.keep && editing && draft ? <RowForm sheet={sheet} draft={draft} /> : null}
    </View>
  );
}

export function MissionDrugSheetView({ sheet }: { sheet: Sheet }) {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled) return null;
  const { rows, shown, filter, keepers, doors, on } = sheet;
  return (
    <KeyboardForm contentContainerStyle={styles.content} testID="drug-sheet-page">
      <Text role="cardTitle" color="secondary" testID="drug-sheet-mission">
        {sheet.mission.name}
      </Text>
      <Text role="reading" testID="drug-sheet-sentence">
        {t('What people typed about what is on site and what is needed. The app works out one thing: on a row with both numbers, how many more are needed than are on site. The anesthesia record never reads it.')}
      </Text>
      <Block title={t('The sheet')} testID="drug-sheet-block">
        <ChoiceChips options={SHEET_FILTERS.map((f) => ({ value: f, label: filterWord(f) }))} value={filter} onChange={on.filter} labelPrefix={t('Show')} />
        {rows.length === 0 ? (
          <Text role="reading" color="secondary" testID="drug-sheet-empty">
            {t('Nothing is on this sheet yet.')}
          </Text>
        ) : shown.length === 0 ? (
          <Text role="reading" color="secondary" testID="drug-sheet-filter-empty">
            {t('No row of the sheet answers this.')}
          </Text>
        ) : (
          shown.map((row) => <SheetRow key={row.id} sheet={sheet} row={row} />)
        )}
      </Block>
      <Block title={t('Who keeps this sheet')} testID="drug-sheet-keepers">
        <Text role="reading">{SHEET_KEEPERS_WORDS[keepers]}</Text>
        <Text role="label" color="secondary">
          {t('Everyone on the mission can read the sheet.')}
        </Text>
        {!doors.keep ? (
          <Text role="reading" color="secondary" testID="drug-sheet-read-only">
            {said(SHEET_READ_ONLY)}
          </Text>
        ) : null}
      </Block>
    </KeyboardForm>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
  row: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  part: {
    gap: 2,
  },
  clashes: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  form: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    gap: spacing.md,
  },
  field: {
    ...typeStyles.reading,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    minHeight: 48,
  },
  number: {
    minWidth: 120,
    alignSelf: 'flex-start',
  },
  buttons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  start: {
    alignSelf: 'flex-start',
  },
});
