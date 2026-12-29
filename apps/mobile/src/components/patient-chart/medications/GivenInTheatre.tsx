// Docs: https://docs.firstline.care/clinicians/prescriptions/
// apps/mobile/src/components/patient-chart/medications/GivenInTheatre.tsx
// "Given in theatre" at the foot of the chart's Medications: what the anesthesia record says
// was given during each of the patient's cases. Read-only. One line per dose that is not
// struck: the time, the drug, the dose and unit as typed, the route; grouped under the case
// and its day, newest case first. The words and the order are the web's
// (apps/web/components/patient-chart/Medications/GivenInTheatre.tsx); both read
// givenInTheatre() in @firstline/shared/anesthesia.
//
// It is a read of the record, never a copy: nothing here is a prescription or a medication
// order, nothing is added up, no unit is converted and no line can be tapped. No colour says
// anything about a dose.
//
// The phone reads its own copy of the chart, so the list is there without a connection. A
// chart this phone does not hold has nothing to read: the block then says so, and does not say
// "Nothing charted in theatre". It draws only while the anesthesia record (a beta feature) is
// switched on; with it off no query runs.
import React from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { TheatreCaseDoses } from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { useAnesthesiaFeature } from '../../../hooks/useAnesthesiaFeature';
import { useGivenInTheatre } from '../../../hooks/useAnesthesiaReadOnly';
import { useChartOnPhone } from '../../../hooks/useChartOnPhone';
import { typeStyles } from '../../../theme/typography';
import {
  GIVEN_EMPTY,
  GIVEN_INTRO,
  GIVEN_LOADING,
  GIVEN_NOT_ON_PHONE,
  GIVEN_NO_ROUTE,
  GIVEN_TITLE,
} from '../../../utils/anesthesia/readOnly';
import { stacksAtFontScale } from '../../../utils/textScale';
import { BetaBadge } from '../anesthesia/parts';

export type GivenState =
  | { status: 'loading' }
  /** The phone does not hold this chart: there is nothing to read here. */
  | { status: 'not-on-phone' }
  | { status: 'loaded'; groups: readonly TheatreCaseDoses[] };

/** The list itself, drawn from what the phone read. No state of its own. */
export const GivenInTheatreList: React.FC<{ state: GivenState }> = ({ state }) => {
  const colors = useThemeColors();
  // Beside the time, a drug's name has too little width on a narrow phone once the text is
  // very large; from the first accessibility size on the time stands above the dose.
  const stacked = stacksAtFontScale(useWindowDimensions().fontScale);
  const groups = state.status === 'loaded' ? state.groups : [];
  return (
    <View
      style={[styles.section, { borderTopColor: colors.border }]}
      accessibilityLabel={GIVEN_TITLE}
      testID="given-in-theatre"
    >
      <View style={styles.titleRow}>
        <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
          {GIVEN_TITLE}
        </Text>
        <BetaBadge testID="given-in-theatre-beta" />
      </View>
      <Text style={[styles.intro, { color: colors.textSecondary }]}>{GIVEN_INTRO}</Text>

      {state.status === 'loading' ? (
        <Text style={[styles.plain, { color: colors.textSecondary }]} testID="given-in-theatre-loading">
          {GIVEN_LOADING}
        </Text>
      ) : null}
      {state.status === 'not-on-phone' ? (
        <Text style={[styles.plain, { color: colors.text }]} accessibilityRole="alert" testID="given-in-theatre-not-on-phone">
          {GIVEN_NOT_ON_PHONE}
        </Text>
      ) : null}
      {state.status === 'loaded' && groups.length === 0 ? (
        <Text style={[styles.plain, { color: colors.textSecondary }]} testID="given-in-theatre-empty">
          {GIVEN_EMPTY}
        </Text>
      ) : null}

      {groups.map((group) => (
        <View
          key={group.caseId}
          style={[styles.group, { borderColor: colors.border, backgroundColor: colors.surface }]}
          testID={`given-in-theatre-case-${group.caseId}`}
        >
          <Text style={[styles.groupTitle, { color: colors.text }]}>{`${group.day} · ${group.operation}`}</Text>
          {group.lines.map((line, index) => (
            <View
              key={line.id}
              style={[
                styles.line,
                stacked && styles.lineStacked,
                index > 0 && styles.lineRule,
                index > 0 && { borderTopColor: colors.border },
              ]}
              accessible
              accessibilityLabel={`${line.time}, ${line.drug} ${line.amount}, ${line.route ?? GIVEN_NO_ROUTE}`}
              testID={`given-in-theatre-dose-${line.id}`}
            >
              <Text style={[styles.time, { color: colors.text }]}>{line.time}</Text>
              <View style={stacked ? styles.whatStacked : styles.what}>
                <Text style={[styles.drug, { color: colors.text }]}>{`${line.drug} ${line.amount}`}</Text>
                <Text style={[styles.route, { color: colors.textSecondary }]}>{line.route ?? GIVEN_NO_ROUTE}</Text>
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
};

const Held: React.FC<{ patientId: string }> = ({ patientId }) => {
  const onPhone = useChartOnPhone(patientId);
  const { loading, groups } = useGivenInTheatre(patientId, true);
  const state: GivenState =
    onPhone === 'checking' || (onPhone === 'here' && loading)
      ? { status: 'loading' }
      : onPhone === 'here'
        ? { status: 'loaded', groups }
        : { status: 'not-on-phone' };
  return <GivenInTheatreList state={state} />;
};

/** Mounted at the foot of the chart's Medications. Absent while the beta feature is off. */
export const GivenInTheatre: React.FC<{ patientId: string }> = ({ patientId }) => {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled || !patientId) return null;
  return <Held patientId={patientId} />;
};

const styles = StyleSheet.create({
  section: {
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    ...typeStyles.cardTitle,
    flexShrink: 1,
  },
  intro: {
    ...typeStyles.caption,
  },
  plain: {
    ...typeStyles.body,
  },
  group: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 4,
  },
  groupTitle: {
    ...typeStyles.bodyStrong,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 6,
  },
  lineStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 2,
  },
  lineRule: {
    borderTopWidth: 1,
  },
  time: {
    ...typeStyles.body,
    fontVariant: ['tabular-nums'],
  },
  what: {
    flex: 1,
    minWidth: 0,
  },
  whatStacked: {
    alignSelf: 'stretch',
  },
  drug: {
    ...typeStyles.body,
  },
  route: {
    ...typeStyles.caption,
  },
});
