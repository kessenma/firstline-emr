// apps/mobile/src/components/admin/sections/appearance/AppearancePreview.tsx
//
// The organization's colours on a small phone screen, light and dark (admin parity M6d), the
// phone's twin of the web's AppearancePreview: a header with the logo, a focused search field,
// filter chips, a chart card with its buttons, a link and the tab bar. Each panel draws with
// createTheme(mode, brand), the same call ThemeProvider makes after a save, so what shows here
// is what the app shows. Nothing outside the panels changes until the colours are saved.
//
// Also the patient page mock (intake form header) the web shows above "Use these colors on
// patient pages".

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ORG_THEME_MODES, type OrgTheme, type OrgThemeMode } from '@firstline/shared/org';
import { borderRadius, createTheme, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { OrgLogo } from '../../../org/OrgLogo';

interface PanelProps {
  mode: OrgThemeMode;
  theme: OrgTheme;
  name: string;
  logoUri: string | null;
}

function Chip({ label, filled, colors }: { label: string; filled: boolean; colors: PanelColors }) {
  return (
    <View
      style={[
        styles.chip,
        filled
          ? { backgroundColor: colors.primary, borderColor: colors.primary }
          : { backgroundColor: colors.surface, borderColor: colors.borderStrong },
      ]}
    >
      <Text style={[styles.chipText, { color: filled ? colors.primaryForeground : colors.text }]}>{label}</Text>
    </View>
  );
}

type PanelColors = ReturnType<typeof createTheme>['colors'];

function Panel({ mode, theme, name, logoUri }: PanelProps) {
  const c = createTheme(mode, theme[mode]).colors;
  return (
    <View
      style={[styles.panel, { backgroundColor: c.background, borderColor: c.border }]}
      testID={`appearance-preview-${mode}`}
      accessibilityLabel={`${mode === 'light' ? 'Light' : 'Dark'} preview`}
    >
      <Text style={[styles.overline, { color: c.textSecondary }]}>{mode === 'light' ? 'LIGHT' : 'DARK'}</Text>

      <View style={styles.header}>
        <OrgLogo size={28} uri={logoUri} label={name} color={c.text} />
        <Text style={[styles.headerTitle, { color: c.text }]} numberOfLines={1}>
          {name}
        </Text>
        <View style={[styles.iconButton, { backgroundColor: c.primary }]}>
          <Text style={[styles.iconButtonText, { color: c.primaryForeground }]}>+</Text>
        </View>
      </View>

      <View style={[styles.search, { backgroundColor: c.surface, borderColor: c.ring }]}>
        <Text style={[styles.body, { color: c.text }]}>Amina</Text>
      </View>

      <View style={styles.row}>
        <Chip label="All" filled colors={c} />
        <Chip label="Waiting" filled={false} colors={c} />
        <Chip label="Seen" filled={false} colors={c} />
      </View>

      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Text style={[styles.cardTitle, { color: c.text }]}>Amina Haddad</Text>
        <Text style={[styles.caption, { color: c.textSecondary }]}>Record no. FL-1042 · 34 years</Text>
        <View style={styles.row}>
          <Chip label="Care team" filled={false} colors={c} />
          <Chip label="Export" filled colors={c} />
        </View>
        <Text style={[styles.body, { color: c.text }]}>
          Read the <Text style={[styles.link, { color: c.primaryText }]}>privacy notice</Text> before you start.
        </Text>
      </View>

      <View style={[styles.tabBar, { backgroundColor: c.surface, borderColor: c.border }]}>
        {['Home', 'Patients', 'Admin'].map((tab, i) => (
          <Text
            key={tab}
            style={[styles.tab, { color: i === 1 ? c.primaryText : c.textSecondary }, i === 1 && styles.tabOn]}
          >
            {tab}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function AppearancePreview({ theme, name, logoUri }: { theme: OrgTheme; name: string; logoUri: string | null }) {
  return (
    <View style={styles.panels} testID="appearance-preview">
      {ORG_THEME_MODES.map(mode => (
        <Panel key={mode} mode={mode} theme={theme} name={name} logoUri={logoUri} />
      ))}
    </View>
  );
}

/** The intake form header with the colours patient pages get when their switch is on. */
export function PatientPagePreview({ theme, name, logoUri }: { theme: OrgTheme; name: string; logoUri: string | null }) {
  return (
    <View style={styles.panels} testID="patient-page-preview">
      {ORG_THEME_MODES.map(mode => {
        const c = createTheme(mode, theme[mode]).colors;
        const accent = theme[mode].brandAccent ?? c.textSecondary;
        return (
          <View key={mode} style={[styles.patientPanel, { backgroundColor: c.background, borderColor: c.border }]}>
            <OrgLogo size={36} uri={logoUri} label={name} color={c.text} />
            <Text style={[styles.bodyStrong, { color: c.text }]}>{name}</Text>
            <View style={[styles.progress, { backgroundColor: c.surfaceSecondary }]}>
              <View style={[styles.progressFill, { backgroundColor: accent }]} />
            </View>
            <View style={[styles.pill, { backgroundColor: c.primary }]}>
              <Text style={[styles.chipText, { color: c.primaryForeground }]}>Submit</Text>
            </View>
            <Text style={[styles.caption, styles.link, { color: c.primaryText }]}>Privacy notice</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  panels: { gap: spacing.sm },
  panel: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.sm, gap: spacing.sm },
  overline: { ...typeStyles.overline },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  headerTitle: { ...typeStyles.cardTitle, flex: 1 },
  iconButton: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  iconButtonText: { ...typeStyles.cardTitle },
  search: { borderWidth: 2, borderRadius: borderRadius.md, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { borderWidth: 1, borderRadius: borderRadius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  chipText: { ...typeStyles.label },
  card: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm, gap: spacing.xs },
  cardTitle: { ...typeStyles.cardTitle },
  body: { ...typeStyles.body },
  bodyStrong: { ...typeStyles.bodyStrong },
  caption: { ...typeStyles.caption },
  link: { textDecorationLine: 'underline' },
  tabBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderWidth: 1,
    borderRadius: borderRadius.pill,
    paddingVertical: 6,
  },
  tab: { ...typeStyles.label },
  tabOn: { textDecorationLine: 'underline' },
  patientPanel: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.xs,
  },
  progress: { height: 6, width: '100%', borderRadius: 3 },
  progressFill: { height: 6, width: '66%', borderRadius: 3 },
  pill: { borderRadius: borderRadius.pill, paddingHorizontal: spacing.lg, paddingVertical: 6, marginTop: spacing.xs },
});
