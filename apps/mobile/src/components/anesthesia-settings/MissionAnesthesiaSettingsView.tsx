// apps/mobile/src/components/anesthesia-settings/MissionAnesthesiaSettingsView.tsx
// A mission's Anesthesia settings page as the phone draws it (round 2, phase 13). This file
// holds no state and asks nobody anything: hooks/useAnesthesiaMissionSettings.ts reads, asks
// the server and saves, and hands the result here, so every state can be drawn in a test.
//
// The web page's blocks in the order a narrow web page has them: the four settings, the team,
// what an admin holds for the whole organization, and the mission's drugs. The words are the
// web page's (@firstline/shared/anesthesia, settingsPage.ts).
//
// One scrolling column. Nothing is fixed to the screen: Save is in the column, under the
// settings it sends. While a field is being typed in, the record's own keyboard frame keeps it
// in sight and offers Hide keyboard (a number pad has no key to put itself away).
//
// With the record switched off this draws nothing.
import React from 'react';
import { StyleSheet } from 'react-native';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import type { MissionSettingsOnPhone } from '../../hooks/useAnesthesiaMissionSettings';
import { spacing } from '../../utils/theme';
import { KeyboardForm } from '../patient-chart/anesthesia/KeyboardForm';
import { Text } from '../ui/Text';
import { DrugsBlock, HeldBlock } from './HeldBlock';
import { SettingsBlock } from './SettingsBlock';
import { TeamBlock } from './TeamBlock';

export function MissionAnesthesiaSettingsView({ page, onOpenDrugs }: { page: MissionSettingsOnPhone; /** Opens the mission's drugs sheet. Left out: the block shows its sentence only. */ onOpenDrugs?: () => void }) {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled) return null;
  return (
    <KeyboardForm contentContainerStyle={styles.content} testID="anesthesia-settings-page">
      <Text role="cardTitle" color="secondary" testID="anesthesia-settings-mission">
        {page.mission.name}
      </Text>
      <SettingsBlock page={page} />
      <TeamBlock page={page} />
      <HeldBlock page={page} />
      <DrugsBlock onOpen={onOpenDrugs} />
    </KeyboardForm>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
    paddingBottom: spacing.huge,
  },
});
