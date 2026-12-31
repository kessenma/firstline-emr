// apps/mobile/src/components/patient-chart/RequestChartAccessSheet.tsx
// Shown when a doctor taps into a chart they are not cleared for.
// Patients are never hidden from the dashboard; specialty is enforced here.
// Two ways in: join the care team (the patient_care_team row), or look at the
// chart for 24 hours with a reason (needs a connection; rules in
// @firstline/shared/care-team chart-look.ts). Both, and every open, are in the
// record of chart access that admins review.

import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { UserPlus, ShieldQuestion, Eye } from 'lucide-react-native';
import { BottomSheet, BottomSheetKeyboardSpacer, BottomSheetTextInput } from '../BottomSheet';
import { startChartLook } from '../../stores/useChartLookStore';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, typography, borderRadius } from '../../utils/theme';
import { useCareTeam } from '../../hooks/useCareTeamActions';
import { useAuth } from '../../contexts/AuthContext';
import {
  CHART_LOOK_ACTION_LABEL,
  CHART_LOOK_EXPLANATION,
  CHART_LOOK_REASON_MAX,
  checkLookReason,
  careTeamRoleDescription,
  careTeamRolesOffered,
  careTeamRoleWord,
  isLeadRole,
  type CareTeamRole,
} from '@firstline/shared/care-team';
import { useModules } from '../../hooks/useModule';
import { isClinician } from '@firstline/shared/user';

interface RequestChartAccessSheetProps {
  visible: boolean;
  onClose: () => void;
  patientId: string;
  /** Why access was refused — comes from `evaluateChartAccess`. */
  message?: string | null;
  /** Called once the user has joined and may proceed into the chart. */
  onGranted: () => void;
}

/**
 * Follows the sheet rules documented on VideoCallSheet and BottomSheet:
 * - stays mounted and toggles `visible` (never `if (!visible) return null`)
 * - content root is a plain View, not a Context.Provider or `flex: 1` — those
 *   measure 0 and the sheet then has no layout to present into
 * - every hook runs in this component body, not inside the children BottomSheet
 *   portals away (the Portal detaches the React context tree)
 * - a sibling of the other dashboard sheets, never nested inside one
 */
export const RequestChartAccessSheet: React.FC<RequestChartAccessSheetProps> = ({
  visible,
  onClose,
  patientId,
  message,
  onGranted,
}) => {
  const colors = useThemeColors();
  const { user } = useAuth();
  const { joinAsRole } = useCareTeam(patientId);
  const [joining, setJoining] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [lookReason, setLookReason] = React.useState('');
  const [looking, setLooking] = React.useState(false);
  const [lookError, setLookError] = React.useState<string | null>(null);
  // Only doctors are ever refused a chart, and only they get the look.
  const canLook = isClinician(user?.accountType) && !!user?.id;
  const reasonOk = checkLookReason(lookReason).ok;

  const handleLook = async () => {
    const reason = checkLookReason(lookReason);
    if (!reason.ok) {
      setLookError(reason.message);
      return;
    }
    if (!user?.id) return;
    setLooking(true);
    setLookError(null);
    try {
      const outcome = await startChartLook(String(user.id), patientId, reason.reason);
      if (!outcome.ok) {
        setLookError(outcome.message);
        return;
      }
      setLookReason('');
      onGranted();
    } finally {
      setLooking(false);
    }
  };

  // Care-team words follow the modules (org-modules D8): no Assistant with surgery off, and the
  // lead reads "Lead clinician". The stored roles don't change.
  const modules = useModules();
  const availableRoles = careTeamRolesOffered(user?.accountType || '', modules);

  const handleJoin = async (role: CareTeamRole) => {
    setJoining(true);
    setError(null);
    try {
      // Local PowerSync write — works offline and syncs to
      // POST /api/patient/care-team when the device reconnects.
      await joinAsRole(role, isLeadRole(role));
      // Only `onGranted` — the parent owns both dismissing and navigating.
      // Calling onClose() first would null out the parent's state before it
      // reads the patient back out of it.
      onGranted();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not join the care team',
      );
    } finally {
      setJoining(false);
    }
  };

  return (
    <BottomSheet
      hideTabBarWhileOpen
      visible={visible}
      onClose={onClose}
      title="Join this patient's care team"
      snapPoint={85}
      showHandle
      showCloseButton
    >
      <View style={styles.content}>
        <View style={styles.messageRow}>
          <ShieldQuestion size={18} color={colors.primary} />
          <Text style={[styles.message, { color: colors.text }]}>
            {message || 'This patient is not assigned to your specialty.'}
          </Text>
        </View>

        <Text style={[styles.subtext, { color: colors.textSecondary }]}>
          Joining records you on the care team so there is a clear trail of who
          accessed this record.
        </Text>

        {availableRoles.length === 0 ? (
          <Text style={[styles.error, { color: colors.error }]}>
            Your account type cannot join care teams. Ask an administrator for
            access.
          </Text>
        ) : (
          <View style={styles.roleList}>
            {availableRoles.map((role) => (
              <TouchableOpacity
                key={role}
                style={[
                  styles.roleButton,
                  { borderColor: colors.borderLight, backgroundColor: colors.surface },
                ]}
                onPress={() => handleJoin(role)}
                disabled={joining}
                activeOpacity={0.7}
              >
                {joining ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <>
                    <UserPlus size={16} color={colors.primary} />
                    <View style={styles.roleTextBlock}>
                      <Text style={[styles.roleLabel, { color: colors.primary }]}>
                        {careTeamRoleWord(role, modules)}
                      </Text>
                      <Text
                        style={[styles.roleDescription, { color: colors.textSecondary }]}
                      >
                        {careTeamRoleDescription(role, modules)}
                      </Text>
                    </View>
                  </>
                )}
              </TouchableOpacity>
            ))}
          </View>
        )}

        {error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}

        {canLook && (
          <View style={[styles.lookBlock, { borderTopColor: colors.borderLight }]}>
            <View style={styles.messageRow}>
              <Eye size={16} color={colors.primary} />
              <Text style={[styles.lookTitle, { color: colors.text }]}>{CHART_LOOK_ACTION_LABEL}</Text>
            </View>
            <Text style={[styles.subtext, { color: colors.textSecondary }]}>{CHART_LOOK_EXPLANATION}</Text>
            <BottomSheetTextInput
              accessibilityLabel="Why you need to look at this chart"
              testID="chart-look-reason"
              style={[
                styles.reasonInput,
                { borderColor: colors.borderLight, color: colors.text, backgroundColor: colors.surface },
              ]}
              placeholder="Reason (required)"
              placeholderTextColor={colors.textSecondary}
              value={lookReason}
              onChangeText={(text) => {
                setLookReason(text);
                setLookError(null);
              }}
              maxLength={CHART_LOOK_REASON_MAX}
              multiline
            />
            {lookError && <Text style={[styles.error, { color: colors.error }]}>{lookError}</Text>}
            <TouchableOpacity
              testID="chart-look-start"
              accessibilityRole="button"
              accessibilityState={{ disabled: looking || !reasonOk }}
              style={[
                styles.roleButton,
                styles.lookButton,
                { borderColor: colors.primary, opacity: looking || !reasonOk ? 0.5 : 1 },
              ]}
              onPress={handleLook}
              disabled={looking || !reasonOk}
              activeOpacity={0.7}
            >
              {looking ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <>
                  <Eye size={16} color={colors.primary} />
                  <Text style={[styles.roleLabel, { color: colors.primary }]}>Start 24-hour look</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        )}
        {/* Room to scroll the reason field above the keyboard (Android doesn't lift sheets). */}
        <BottomSheetKeyboardSpacer />
      </View>
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  message: {
    flex: 1,
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
  },
  subtext: { fontSize: typography.fontSize.sm },
  roleList: { gap: spacing.sm },
  roleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  roleTextBlock: { flex: 1 },
  roleLabel: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  roleDescription: { fontSize: typography.fontSize.xs },
  error: { fontSize: typography.fontSize.sm },
  lookBlock: { gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
  lookTitle: {
    flex: 1,
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  reasonInput: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 64,
    textAlignVertical: 'top',
    fontSize: typography.fontSize.base,
  },
  lookButton: { justifyContent: 'center' },
});
