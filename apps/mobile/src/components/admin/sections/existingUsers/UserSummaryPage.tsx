// apps/mobile/src/components/admin/sections/existingUsers/UserSummaryPage.tsx
// The person sheet's first page: who they are, the actions (as the web's row of buttons, here
// as a grid of buttons that fit a phone), their profile as the server has it, and the two
// histories. Before the server's copy arrives (or without a connection) the page shows what
// the phone has synced, and editing waits for the server's copy.
import { clinicalDateOr } from '@firstline/shared/i18n';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FileText, Globe, LogOut, Pencil } from 'lucide-react-native';
import { accountTypeWord } from '@firstline/shared/patient';
import { isClinician } from '@firstline/shared/user';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import type { ExistingUserSummary } from '../../../../types/admin';
import type { ExistingUserDetailsViewModel } from '../../../../viewModels/admin/useExistingUserDetailsViewModel';
import { SheetError, SheetLoading } from './SheetStates';
import { CallHistory, ProfileHistory } from './UserHistorySection';

function formatDay(day: string | null | undefined): string {
  if (!day) return 'Not set';
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return Number.isNaN(date.getTime())
    ? 'Not set'
    : clinicalDateOr(date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), date);
}

function formatApproval(value: string | Date | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? null
    : clinicalDateOr(d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), d);
}

function Row({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]} testID={testID}>
      <Text style={[typeStyles.label, styles.rowLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[typeStyles.body, styles.rowValue, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const list = (values: readonly string[] | null | undefined) => (values && values.length ? values.join(', ') : 'None');

interface UserSummaryPageProps {
  user: ExistingUserSummary;
  details: ExistingUserDetailsViewModel;
  onEdit: () => void;
  onAssignMission: () => void;
  onEndSessions: () => void;
  onLicenses: () => void;
}

export function UserSummaryPage({
  user,
  details,
  onEdit,
  onAssignMission,
  onEndSessions,
  onLicenses,
}: UserSummaryPageProps) {
  const colors = useThemeColors();
  const { profile } = details;
  const loaded = profile.status === 'ready' ? profile.value : null;
  const name = loaded ? `${loaded.firstName} ${loaded.lastName}` : `${user.firstName} ${user.lastName}`;
  const accountType = loaded?.accountType ?? user.accountType;
  const approved = formatApproval(user.approvalDate);

  return (
    <View testID="user-summary-page">
      <View style={styles.identity}>
        <Text style={[typeStyles.sectionTitle, { color: colors.text }]} testID="user-summary-name">
          {name.trim()}
        </Text>
        <Text style={[typeStyles.body, { color: colors.textSecondary }]}>{user.email}</Text>
        <View style={styles.badges}>
          <View style={[styles.badge, { backgroundColor: colors.primary + '20' }]}>
            <Text style={[typeStyles.label, { color: colors.primary }]}>{accountTypeWord(accountType)}</Text>
          </View>
          <View
            style={[styles.badge, { backgroundColor: (user.authorized ? colors.success : colors.error) + '20' }]}
          >
            <Text style={[typeStyles.label, { color: user.authorized ? colors.success : colors.error }]}>
              {user.authorized ? 'Authorized' : 'Pending'}
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.actions}>
        <View style={styles.actionCell}>
          <Button
            variant="outline"
            leftIcon={Pencil}
            onPress={onEdit}
            disabled={!loaded}
            testID="user-action-edit"
          >
            Edit profile
          </Button>
        </View>
        <View style={styles.actionCell}>
          <Button variant="outline" leftIcon={Globe} onPress={onAssignMission} testID="user-action-mission">
            Add to a mission
          </Button>
        </View>
        <View style={styles.actionCell}>
          <Button variant="outline" leftIcon={LogOut} onPress={onEndSessions} testID="user-action-sessions">
            End sessions
          </Button>
        </View>
        {isClinician(accountType) && (
          <View style={styles.actionCell}>
            <Button variant="outline" leftIcon={FileText} onPress={onLicenses} testID="user-action-license">
              Medical license
            </Button>
          </View>
        )}
      </View>

      <View style={styles.part}>
        <Text style={[typeStyles.overline, styles.partTitle, { color: colors.textSecondary }]}>Profile</Text>
        {profile.status === 'loading' || profile.status === 'idle' ? (
          <SheetLoading label="Loading the profile..." testID="user-profile-loading" />
        ) : profile.status === 'error' ? (
          <>
            <SheetError message={profile.message} onRetry={details.loadProfile} testID="user-profile-error" />
            <Text style={[typeStyles.caption, { color: colors.textSecondary }]}>
              Below is what this phone has. Editing needs the profile from the server.
            </Text>
          </>
        ) : null}
        <Row label="Account type" value={accountTypeWord(accountType)} />
        <Row label="Specialties" value={list(loaded?.doctorSpecialty ?? user.doctorSpecialty)} testID="user-row-specialties" />
        <Row label="Countries" value={list(loaded?.countries ?? user.countries)} />
        {loaded && (
          <>
            <Row label="Languages" value={list(loaded.languages)} />
            <Row label="Gender" value={loaded.gender ?? 'Not set'} />
            <Row label="Date of birth" value={formatDay(loaded.dob)} />
          </>
        )}
        {approved && <Row label="Approved" value={approved} />}
      </View>

      <ProfileHistory log={details.log} viewerId={details.viewerId} onLoad={details.loadLog} />
      <CallHistory calls={details.calls} onLoad={details.loadCalls} />
    </View>
  );
}

const styles = StyleSheet.create({
  identity: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    gap: spacing.xs,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  badge: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.md,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: spacing.lg - spacing.xs,
    paddingTop: spacing.lg,
  },
  actionCell: {
    width: '50%',
    padding: spacing.xs,
  },
  part: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  partTitle: {
    marginBottom: spacing.xs,
  },
  row: {
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 2,
  },
  rowLabel: {},
  rowValue: {},
});
