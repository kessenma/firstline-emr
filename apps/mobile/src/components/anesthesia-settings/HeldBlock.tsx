// apps/mobile/src/components/anesthesia-settings/HeldBlock.tsx
// What an admin holds for the whole organization, on the phone's Anesthesia settings page: the
// drug list, the case templates, the limit table picked and the clearances asked for. Read
// only, with the web page's words and order. Under each list is one line saying where it is
// changed: the drug list and the templates are edited on the web, and their history is there.
//
// Then the mission's drugs sheet: the web page's sentence, and a button that opens the sheet.
// Nothing here is a number of a dose, and nothing else can be tapped.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { ADMIN_HOLDS_TITLE, DRUGS_LINK_NOT_YET, DRUGS_LINK_TITLE, askAnAdmin } from '@firstline/shared/anesthesia';
import type { MissionSettingsOnPhone } from '../../hooks/useAnesthesiaMissionSettings';
import { said } from '../../utils/anesthesia/reader';
import { spacing } from '../../utils/theme';
import { Text } from '../ui/Text';
import { SettingsDrugsLink } from '../anesthesia-drugs/SettingsDrugsLink';
import { Block, Rule } from './parts';

type Page = Pick<MissionSettingsOnPhone, 'held' | 'organization'>;

export function HeldBlock({ page }: { page: Page }) {
  return (
    <Block title={said(ADMIN_HOLDS_TITLE)} description={askAnAdmin(page.organization)} testID="anesthesia-settings-held">
      {page.held.map((line) => (
        <React.Fragment key={line.key}>
          <Rule />
          <View style={styles.line} testID={`anesthesia-held-${line.key}`}>
            <Text role="label" color="secondary">
              {line.label}
            </Text>
            <Text role="reading">{line.value}</Text>
            {line.where ? (
              <Text role="label" color="secondary" testID={`anesthesia-held-${line.key}-where`}>
                {said(line.where)}
              </Text>
            ) : null}
          </View>
        </React.Fragment>
      ))}
    </Block>
  );
}

export function DrugsBlock({ onOpen }: { onOpen?: () => void }) {
  return (
    <Block title={said(DRUGS_LINK_TITLE)} description={said(DRUGS_LINK_NOT_YET)} testID="anesthesia-settings-drugs">
      {onOpen ? <SettingsDrugsLink onOpen={onOpen} /> : null}
    </Block>
  );
}

const styles = StyleSheet.create({
  line: {
    gap: 2,
    paddingVertical: spacing.xs,
  },
});
