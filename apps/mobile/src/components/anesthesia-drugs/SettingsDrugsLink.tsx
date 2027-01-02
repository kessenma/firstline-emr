// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// apps/mobile/src/components/anesthesia-drugs/SettingsDrugsLink.tsx
// The way in to a mission's drugs sheet from the mission's Anesthesia settings screen: a button
// in that page's "Drugs on this mission" block. The screen hands over the way to the sheet
// (`onOpen`), so the settings page itself needs no navigation. A door and nothing more; with
// the record switched off nothing is drawn.
import React from 'react';
import { StyleSheet } from 'react-native';
import { t } from '@firstline/shared/i18n';
import { useAnesthesiaFeature } from '../../hooks/useAnesthesiaFeature';
import { Button } from '../ui/Button';

export function SettingsDrugsLink({ onOpen }: { onOpen: () => void }) {
  const { enabled } = useAnesthesiaFeature();
  if (!enabled) return null;
  return (
    <Button variant="outline" onPress={onOpen} style={styles.start} testID="anesthesia-settings-open-drugs">
      {t('Open the drugs sheet')}
    </Button>
  );
}

const styles = StyleSheet.create({
  start: {
    alignSelf: 'flex-start',
  },
});
