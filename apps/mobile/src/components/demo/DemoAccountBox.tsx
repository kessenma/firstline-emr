// apps/mobile/src/components/demo/DemoAccountBox.tsx
//
// "Your demo account" in Profile (docs/features/specialties-and-demo-entry, "The demo entry":
// Profile, on a demo): what the visitor's own account is, and a switch for its admin rights.
// Shown only on a demo whose profile has `demo.entry`, and only for a visitor's own account (its
// made-up address says so): a seeded account, every account of an organization's server and a
// visitor of an older demo never see it.
//
// The switch asks the server (POST /api/demo/me), and then the phone reads its rights from
// the server again (useAuth().refreshRights): the admin tab comes or goes with the answer,
// and the charts this phone holds follow through sync, because the server keeps who holds
// which chart by the account's rights (docs/features/chart-access-sync.md). Nothing here
// changes what the phone believes on its own.
//
// The words are the web's (utils/demoWizard.ts, ACCOUNT_BOX_TEXT). The plan's link to "Start
// here" is left out with the wizard's third question (LEFT_OUT_UNTIL_START_HERE).
import React, { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useOrgProfile } from '../../hooks/useOrgProfile';
import { getBaseUrl } from '../../config';
import { palette } from '../../utils/colors';
import { ACCOUNT_BOX_TEXT as T, BIG_TEXT_SCALE, hasEntryChoices, ownAccountWords, showsAccountBox } from '../../utils/demoWizard';
import { setOwnDemoAdminRights } from '../../services/demoWizardCalls';
import { authService } from '../../services/AuthService';

export const DemoAccountBox: React.FC = () => {
  const { user, refreshRights } = useAuth();
  const { isDemo, demo } = useOrgProfile();
  const colors = useThemeColors();
  const bigText = useWindowDimensions().fontScale >= BIG_TEXT_SCALE;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // What the visitor asked for, shown while the answer is on its way; null follows the account.
  const [asked, setAsked] = useState<boolean | null>(null);
  const lock = useRef(false);

  // A demo from before the entry asked questions has no request for this switch either: there
  // Profile stays as it was.
  if (!user || !showsAccountBox(isDemo, user.email) || !hasEntryChoices(demo?.entry)) return null;
  const on = asked ?? user.isAdmin === true;

  const switchRights = async (wanted: boolean) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setProblem(null);
    setAsked(wanted);
    const result = await setOwnDemoAdminRights(getBaseUrl(), wanted);
    if (result.ok) {
      // The rights come from the server, not from this call's answer. A check that was
      // already on its way may have read them before the switch: ask once more then.
      await refreshRights();
      if ((authService.getCurrentUser()?.isAdmin === true) !== result.adminRights) await refreshRights();
    } else {
      setProblem(result.error);
    }
    setAsked(null);
    lock.current = false;
    setBusy(false);
  };

  return (
    <View
      style={[styles.box, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
      testID="demo-account-box"
    >
      <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">
        {T.title}
      </Text>
      <Text style={[styles.line, { color: colors.textSecondary }]} testID="demo-account-line">
        {ownAccountWords(demo?.entry, {
          accountType: user.accountType,
          specialties: Array.isArray(user.doctorSpecialty) ? user.doctorSpecialty : null,
          email: user.email,
        })}
      </Text>
      <View style={styles.row}>
        <Switch
          value={on}
          onValueChange={(wanted) => void switchRights(wanted)}
          // Not disabled while it works (a disabled switch looks switched off): a second
          // change before the answer is ignored by the lock above.
          accessibilityLabel={`${T.rights}. ${T.rightsNote}`}
          accessibilityState={{ checked: on, busy }}
          trackColor={{ true: palette.teal[500], false: colors.border }}
          testID="demo-admin-rights"
        />
        <View style={styles.rowText}>
          <View style={styles.rightsLine}>
            <Text style={[styles.rights, { color: colors.text }]}>{T.rights}</Text>
            {busy ? <ActivityIndicator size="small" color={colors.textSecondary} /> : null}
          </View>
          {bigText ? null : <Text style={[styles.line, { color: colors.textSecondary }]}>{T.rightsNote}</Text>}
        </View>
      </View>
      {/* At the large text sizes the note takes the full width under the switch. */}
      {bigText ? <Text style={[styles.line, { color: colors.textSecondary }]}>{T.rightsNote}</Text> : null}
      <Text style={[styles.line, { color: colors.textSecondary }]}>{T.changeNote}</Text>
      {problem ? (
        <Text style={[styles.line, { color: colors.error }]} accessibilityRole="alert" testID="demo-account-problem">
          {problem}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    gap: 10,
    padding: 14,
    marginBottom: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  title: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
  },
  line: {
    fontSize: 14,
    lineHeight: 19,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rightsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rights: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
  },
});
