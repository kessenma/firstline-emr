// apps/mobile/src/components/anesthesia-settings/TeamBlock.tsx
// The team of a mission on the phone's Anesthesia settings page: the mission's current members
// from the rows this phone holds, the leads first with their labels, then people holding
// Anesthesia, then the rest (the web page's order), and the names on its list of local staff.
//
// A lead's label comes from the one file that spells it (leadLabelsOnPage reads
// packages/shared/src/my-cases/missionRoleLabels.ts). A person's level is a label only the
// server has: the line shows once it answered, and without a connection it is left out, never
// guessed. Neither gives anyone a right, and nothing here can be tapped except the title,
// which folds the list.
import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import {
  LEVELS_NEED_A_CONNECTION,
  LEVEL_IS_A_LABEL,
  LOCAL_STAFF_TITLE,
  NO_MISSION_TEAM,
  NO_SPECIALTY_ON_ACCOUNT,
  TEAM_EMPTY,
  TEAM_TITLE,
  levelLine,
  teamCountWords,
} from '@firstline/shared/anesthesia';
import { useThemeColors } from '../../contexts/ThemeContext';
import type { MissionSettingsOnPhone } from '../../hooks/useAnesthesiaMissionSettings';
import { initialsForName } from '../../utils/myCases/faces';
import { said } from '../../utils/anesthesia/reader';
import { borderRadius, spacing } from '../../utils/theme';
import { Avatar } from '../ui/Avatar';
import { LEAD_NAME_ROW, LeadLabel } from '../ui/LeadLabel';
import { Text } from '../ui/Text';
import { Block, Rule } from './parts';

type Page = Pick<MissionSettingsOnPhone, 'mission' | 'team' | 'levelsKnown' | 'localStaff'>;

const FACE = 40;

export function TeamBlock({ page }: { page: Page }) {
  const colors = useThemeColors();
  const [open, setOpen] = useState(true);
  const { mission, team, localStaff, levelsKnown } = page;

  if (mission.id === null) return <Block title={said(TEAM_TITLE)} description={said(NO_MISSION_TEAM)} testID="anesthesia-settings-team" />;

  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={[styles.block, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="anesthesia-settings-team">
      <TouchableOpacity
        onPress={() => setOpen((now) => !now)}
        style={styles.head}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={said(TEAM_TITLE)}
        testID="anesthesia-settings-team-fold"
      >
        <View style={styles.grow}>
          <Text role="sectionTitle" accessibilityRole="header">
            {said(TEAM_TITLE)}
          </Text>
          <Text role="label" color="secondary" testID="anesthesia-settings-team-count">
            {teamCountWords(team.length, localStaff.length)}
          </Text>
        </View>
        <Chevron size={22} color={colors.textSecondary} />
      </TouchableOpacity>

      {open ? (
        <>
          <Text role="label" color="secondary" testID="anesthesia-settings-level-note">
            {said(levelsKnown ? LEVEL_IS_A_LABEL : LEVELS_NEED_A_CONNECTION)}
          </Text>
          {team.length === 0 ? (
            <Text role="reading" color="secondary">
              {said(TEAM_EMPTY)}
            </Text>
          ) : (
            team.map((person) => (
              <React.Fragment key={person.id}>
                <Rule />
                <View style={styles.person} testID={`anesthesia-team-${person.id}`}>
                  <View accessible={false} importantForAccessibility="no-hide-descendants">
                    <Avatar
                      key={person.image ?? 'initials'}
                      src={person.image ?? undefined}
                      initials={initialsForName(person.name)}
                      alt={person.name}
                      size={FACE}
                      style={{ borderWidth: 1, borderColor: colors.borderStrong }}
                      textStyle={{ color: colors.text }}
                    />
                  </View>
                  <View style={styles.grow}>
                    <View style={LEAD_NAME_ROW}>
                      <Text role="bodyStrong">{person.name}</Text>
                      {person.labels.map((label) => (
                        <LeadLabel key={label} label={label} testID={`anesthesia-team-${person.id}-label`} />
                      ))}
                    </View>
                    <Text role="label" color="secondary">
                      {person.specialties.length > 0 ? person.specialties.join(', ') : said(NO_SPECIALTY_ON_ACCOUNT)}
                    </Text>
                    {person.level !== null ? (
                      <Text role="label" testID={`anesthesia-team-${person.id}-level`}>
                        {levelLine(person.level)}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </React.Fragment>
            ))
          )}
          {localStaff.length > 0 ? (
            <View style={styles.staff} testID="anesthesia-settings-local-staff">
              <Rule />
              <Text role="label" color="secondary" accessibilityRole="header">
                {said(LOCAL_STAFF_TITLE)}
              </Text>
              {localStaff.map((person) => (
                <View key={`${person.name}|${person.role ?? ''}`}>
                  <Text role="bodyStrong">{person.name}</Text>
                  {person.role ? (
                    <Text role="label" color="secondary">
                      {person.role}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
  },
  grow: {
    flex: 1,
    gap: 2,
  },
  person: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  staff: {
    gap: spacing.sm,
  },
});
