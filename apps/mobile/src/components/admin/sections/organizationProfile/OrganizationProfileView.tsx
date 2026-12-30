// apps/mobile/src/components/admin/sections/organizationProfile/OrganizationProfileView.tsx
//
// Admin "Organization Profile" on the phone (admin parity M6c), the web section's cards in a
// phone layout (plan D13): the details shown as a summary with "Edit details", which opens the
// form in a sheet of its own; then Patient pages (Powered by), Phones (offline code list),
// Mission files, Two-factor resets and the month names, each saved on its own as on the web.
// The "publish again" banner shows when published legal documents carry old details.
//
// The organization profile is not synced to phones: the section reads the admin route, says so
// when there is no connection, and this phone's own copy is fetched again after a save. On a
// demo every control is shown and locked (the server refuses the saves there).

import React, { useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { ExternalLink } from 'lucide-react-native';
import { PHONE_CODE_LIST_SIZES } from '@firstline/shared/org';
import {
  DEFAULT_MISSION_FILE_ACCESS,
  MISSION_FILE_ACCESS_LABELS,
  MISSION_FILE_ACCESS_VALUES,
} from '@firstline/shared/media';
import {
  DEFAULT_TWO_FACTOR_RESET_POLICY,
  TWO_FACTOR_RESET_POLICIES,
  TWO_FACTOR_RESET_POLICY_LABELS,
} from '@firstline/shared/2fa';
import { DEMO_BLOCKED_MESSAGE } from '@firstline/shared/demo';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { getBaseUrl } from '../../../../config';
import { webAdminSectionUrl } from '../../../../utils/setupChecklist';
import { Button } from '../../../ui/Button';
import { CardNote, RadioRows, SettingsCard } from '../../shared/SettingsParts';
import { SwitchRow } from '../../shared/SettingsSwitchRow';
import { OrgDetailsSheet } from './OrgDetailsSheet';
import { MonthNamesCard } from './MonthNamesCard';
import {
  DETAIL_FIELDS,
  detailsCaption,
  detailsFromProfile,
  formatCount,
  republishBannerText,
} from '../../../../utils/admin/orgProfileAdmin';
import {
  useOrganizationProfileViewModel,
  type OrgBusy,
  type OrganizationProfileViewModel,
} from '../../../../viewModels/admin/useOrganizationProfileViewModel';

interface Props {
  /** True on a demo server: the profile is shown, not changed. */
  demo?: boolean;
}

/** The note a card shows: "Saving…" while its save runs, else the last outcome of that card. */
function noteFor(vm: OrganizationProfileViewModel, card: OrgBusy) {
  if (vm.busy === card) return { kind: 'saved' as const, text: 'Saving…' };
  return vm.notice && vm.notice.card === card ? vm.notice : null;
}

export default function OrganizationProfileView({ demo = false }: Props) {
  const colors = useThemeColors();
  const vm = useOrganizationProfileViewModel();
  const [editing, setEditing] = useState(false);
  const locked = demo || vm.busy !== null;

  if (vm.loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (vm.loadError || !vm.profile) {
    return (
      <View style={styles.content}>
        <Text style={[styles.body, { color: colors.text }]} accessibilityRole="alert">
          {vm.loadError ?? "Couldn't load the organization profile"}
        </Text>
        <Button variant="outline" onPress={() => void vm.reload()}>
          Try again
        </Button>
      </View>
    );
  }

  const p = vm.profile;
  const banner = republishBannerText(vm.documentsWithOldDetails);
  // Appearance is still on the web admin (plan M6d).
  const appearanceUrl = webAdminSectionUrl(getBaseUrl(), 'appearance');
  const detailsNote = noteFor(vm, 'details');
  const stored = detailsFromProfile(p);

  return (
    <View style={styles.content} testID="admin-organization-profile">
      {demo ? (
        <Text style={[styles.caption, { color: colors.textSecondary }]}>
          {`${DEMO_BLOCKED_MESSAGE}: the profile is shown, not changed.`}
        </Text>
      ) : null}

      {banner ? (
        <View
          style={[styles.banner, { borderColor: colors.warning, backgroundColor: colors.warning + '1A' }]}
          testID="org-republish-banner"
        >
          <Text style={[styles.body, { color: colors.text }]}>{banner}</Text>
          <Button
            size="sm"
            onPress={() => void vm.republish()}
            loading={vm.busy === 'republish'}
            disabled={locked}
            testID="org-republish"
            style={styles.start}
          >
            Publish them again
          </Button>
        </View>
      ) : null}
      <CardNote note={noteFor(vm, 'republish')} testID="org-republish-note" />

      <SettingsCard title="Organization details" caption={detailsCaption(p)} testID="org-details">
        {DETAIL_FIELDS.map(field => {
          const value = stored[field.key].trim();
          return (
            <View key={field.key} style={styles.detailRow}>
              <Text style={[styles.caption, { color: colors.textSecondary }]}>{field.label}</Text>
              <Text
                style={[styles.body, { color: value ? colors.text : colors.textSecondary }]}
                testID={`org-detail-${field.key}`}
              >
                {value || 'Not set'}
              </Text>
            </View>
          );
        })}
        <Button
          variant="outline"
          size="sm"
          onPress={() => setEditing(true)}
          disabled={locked}
          testID="org-edit-details"
          style={styles.start}
        >
          Edit details
        </Button>
        {!editing ? <CardNote note={detailsNote} testID="org-details-note" /> : null}
      </SettingsCard>

      <View style={[styles.linkRow, { borderColor: colors.border }]}>
        <Text style={[styles.body, styles.flex, { color: colors.text }]}>
          The logo and your organization's colors are in Appearance.
        </Text>
        <Button
          variant="outline"
          size="sm"
          rightIcon={ExternalLink}
          onPress={() => void Linking.openURL(appearanceUrl).catch(() => undefined)}
          accessibilityLabel="Open Appearance on the web"
          testID="org-open-appearance"
        >
          Open Appearance
        </Button>
      </View>

      <SettingsCard title="Patient pages" caption="The intake form, prescription page and video call page." testID="org-patient-pages">
        <SwitchRow
          label="Show “Powered by Firstline”"
          hint="A small link in the footer of patient pages."
          value={vm.showPoweredBy}
          locked={locked}
          testID="org-powered-by"
          onChange={vm.setShowPoweredBy}
        />
        <Button
          size="sm"
          onPress={() => void vm.savePoweredBy()}
          disabled={locked || !vm.poweredByChanged}
          loading={vm.busy === 'patientPages'}
          testID="org-save-patient-pages"
          style={styles.start}
        >
          Save patient page setting
        </Button>
        <CardNote note={noteFor(vm, 'patientPages')} />
      </SettingsCard>

      <SettingsCard
        title="Phones"
        caption="Which ICD-10 code list the iPhone and Android app search when they have no connection. Online, phones search the full list on this server either way. Both lists are already in the app; nothing extra is downloaded."
        testID="org-phones"
      >
        <RadioRows
          choices={[
            {
              value: 'common',
              label: `Common codes (${formatCount(PHONE_CODE_LIST_SIZES.common)}, default)`,
              help: 'Diagnoses seen often in clinics and emergency rooms, plus conditions common in humanitarian work.',
            },
            {
              value: 'extended',
              label: `Larger list (${formatCount(PHONE_CODE_LIST_SIZES.extended)})`,
              help: 'Adds less frequent diagnoses. Searches stay fast; results can be longer.',
            },
          ]}
          value={vm.phoneCodeList}
          locked={locked}
          onChoose={list => void vm.pickPhoneCodeList(list)}
          groupLabel="Offline code list on phones"
          testIDPrefix="org-code-list"
        />
        <CardNote note={noteFor(vm, 'phoneCodeList')} />
      </SettingsCard>

      <SettingsCard
        title="Mission files"
        caption="Who can open a mission's files (attachments and hospital photos). Members and admins always can; others can ask to join the mission."
        testID="org-mission-files"
      >
        <RadioRows
          choices={MISSION_FILE_ACCESS_VALUES.map(value => ({
            value,
            label: MISSION_FILE_ACCESS_LABELS[value],
            isDefault: value === DEFAULT_MISSION_FILE_ACCESS,
          }))}
          value={vm.missionFileAccess}
          locked={locked}
          onChoose={vm.setMissionFileAccess}
          groupLabel="Who can open a mission's files"
          testIDPrefix="org-mission-files"
        />
        <Button
          size="sm"
          onPress={() => void vm.saveMissionFiles()}
          disabled={locked || !vm.missionFileAccessChanged}
          loading={vm.busy === 'missionFiles'}
          testID="org-save-mission-files"
          style={styles.start}
        >
          Save mission file setting
        </Button>
        <CardNote note={noteFor(vm, 'missionFiles')} />
      </SettingsCard>

      <SettingsCard
        title="Two-factor resets"
        caption="Who can reset someone's two-factor sign-in when they lose their phone (Password & 2FA Reset). Password resets aren't affected. When resets are off, backup codes still work and the server operator can still reset an account."
        testID="org-two-factor-resets"
      >
        <RadioRows
          choices={TWO_FACTOR_RESET_POLICIES.map(value => ({
            value,
            label: TWO_FACTOR_RESET_POLICY_LABELS[value],
            isDefault: value === DEFAULT_TWO_FACTOR_RESET_POLICY,
          }))}
          value={vm.twoFactorResetPolicy}
          locked={locked}
          onChoose={vm.setTwoFactorResetPolicy}
          groupLabel="Who can reset two-factor sign-in"
          testIDPrefix="org-two-factor"
        />
        <Button
          size="sm"
          onPress={() => void vm.saveTwoFactorResets()}
          disabled={locked || !vm.twoFactorResetPolicyChanged}
          loading={vm.busy === 'twoFactorResets'}
          testID="org-save-two-factor"
          style={styles.start}
        >
          Save two-factor reset setting
        </Button>
        <CardNote note={noteFor(vm, 'twoFactorResets')} />
      </SettingsCard>

      <MonthNamesCard demo={demo} />

      <OrgDetailsSheet
        visible={editing}
        details={vm.details}
        fieldErrors={vm.fieldErrors}
        saving={vm.busy === 'details'}
        error={detailsNote?.kind === 'error' ? detailsNote.text : null}
        onChange={vm.setDetail}
        onCancel={() => {
          vm.resetDetails();
          setEditing(false);
        }}
        onSave={() => {
          void vm.saveDetails().then(saved => {
            if (saved) setEditing(false);
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { padding: spacing.lg, alignItems: 'center' },
  content: { paddingHorizontal: spacing.base, paddingBottom: spacing.base, gap: spacing.md },
  body: { ...typeStyles.body },
  caption: { ...typeStyles.caption },
  banner: { borderWidth: 1, borderRadius: borderRadius.lg, padding: spacing.md, gap: spacing.sm },
  detailRow: { gap: 2 },
  linkRow: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  start: { alignSelf: 'flex-start' },
  flex: { flexShrink: 1 },
});
