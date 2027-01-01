// apps/mobile/src/components/patient-chart/CareTeamSheet.tsx
// Care team bottom sheet for viewing/joining/leaving care team in patient chart

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import {
  Crown,
  UserPlus,
  LogOut,
  ShieldMinus,
} from 'lucide-react-native';
import { BottomSheet } from '../BottomSheet';
import { useCareTeam } from '../../hooks/useCareTeamActions';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeColors } from '../../contexts/ThemeContext';
import {
  careTeamRoleBadge,
  careTeamRolesOffered,
  careTeamRoleWord,
  leadWord,
  ROLE_BADGE_COLORS,
  isLeadRole,
} from '@firstline/shared/care-team';
import { useModules } from '../../hooks/useModule';
import type { CareTeamRole } from '@firstline/shared/care-team';
import { Button } from '../ui/Button';
import { typeStyles, fontForWeight } from '../../theme/typography';
import { t } from '@firstline/shared/i18n';

interface CareTeamSheetProps {
  visible: boolean;
  onClose: () => void;
  patientId: string;
}

export const CareTeamSheet: React.FC<CareTeamSheetProps> = ({
  visible,
  onClose,
  patientId,
}) => {
  const { user } = useAuth();
  const colors = useThemeColors();
  const {
    careTeam,
    loading,
    isCurrentUserOnTeam,
    isCurrentUserLead,
    joinAsRole,
    yieldLead,
    leaveTeam,
  } = useCareTeam(patientId);

  const [actionLoading, setActionLoading] = useState(false);
  // Care-team words follow the modules (org-modules D8): with surgery off the lead reads
  // "Lead clinician" and Assistant is not offered. The stored roles don't change.
  const modules = useModules();
  const availableRoles = careTeamRolesOffered(user?.accountType || '', modules);

  const handleJoinAsRole = async (role: CareTeamRole) => {
    setActionLoading(true);
    try {
      await joinAsRole(role, isLeadRole(role));
    } catch {
      Alert.alert('Error', 'Failed to join care team. Please try again.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleYieldLead = async () => {
    Alert.alert(
      'Yield Lead',
      leadWord(modules) === 'lead surgeon'
        ? t('Are you sure you want to yield lead surgeon role?')
        : t('Are you sure you want to yield lead clinician role?'),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yield Lead',
          onPress: async () => {
            setActionLoading(true);
            try {
              await yieldLead();
            } catch {
              Alert.alert('Error', 'Failed to yield lead. Please try again.');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ],
    );
  };

  const handleLeaveTeam = async () => {
    Alert.alert(
      'Leave Team',
      'Are you sure you want to leave this care team?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            setActionLoading(true);
            try {
              await leaveTeam();
            } catch {
              Alert.alert('Error', 'Failed to leave team. Please try again.');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ],
    );
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={`Care Team (${careTeam.length})`}
      snapPoint={60}
    >
      {/* Loading */}
      {loading && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Loading care team...</Text>
        </View>
      )}

      {/* Empty State */}
      {!loading && careTeam.length === 0 && (
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          No team members yet. Be the first to join!
        </Text>
      )}

      {/* Team Members */}
      {!loading && careTeam.length > 0 && (
        <View style={styles.membersList}>
          {careTeam.map((member) => {
            const badgeColor = ROLE_BADGE_COLORS[member.role as CareTeamRole] || ROLE_BADGE_COLORS.coordinator;
            const currentUserId = String(user?.id || '');
            const isCurrentUser = member.userId === currentUserId;

            return (
              <View key={member.id} style={[styles.memberRow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <View style={styles.memberInfo}>
                  {member.isLead && (
                    <Crown size={16} color={colors.warning} />
                  )}
                  <View>
                    <Text style={[styles.memberName, { color: colors.text }, member.isLead && styles.memberNameLead]}>
                      {member.userName || member.userEmail || 'Unknown'}
                      {isCurrentUser ? ' (you)' : ''}
                    </Text>
                  </View>
                </View>
                <View style={[styles.roleBadge, { backgroundColor: badgeColor.bg }]}>
                  <Text style={[styles.roleBadgeText, { color: badgeColor.text }]}>
                    {careTeamRoleBadge(member.role, modules)}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Actions */}
      {!loading && (
        <View style={[styles.actionsContainer, { borderTopColor: colors.border }]}>
          {/* Join Team */}
          {!isCurrentUserOnTeam && availableRoles.length > 0 && (
            <View>
              <Text style={[styles.actionLabel, { color: colors.textSecondary }]}>Join as:</Text>
              <View style={styles.roleButtons}>
                {availableRoles.map((role) => {
                  return (
                    <Button
                      key={role}
                      variant="outline"
                      size="sm"
                      leftIcon={UserPlus}
                      onPress={() => handleJoinAsRole(role)}
                      loading={actionLoading}
                    >
                      {careTeamRoleWord(role, modules)}
                    </Button>
                  );
                })}
              </View>
            </View>
          )}

          {/* On-team actions */}
          {isCurrentUserOnTeam && (
            <View style={styles.onTeamActions}>
              {isCurrentUserLead && (
                <Button
                  variant="outline"
                  size="sm"
                  leftIcon={ShieldMinus}
                  onPress={handleYieldLead}
                  disabled={actionLoading}
                >
                  Yield Lead
                </Button>
              )}
              <Button
                variant="destructive-quiet"
                size="sm"
                leftIcon={LogOut}
                onPress={handleLeaveTeam}
                disabled={actionLoading}
              >
                Leave Team
              </Button>
            </View>
          )}
        </View>
      )}
    </BottomSheet>
  );
};

const styles = StyleSheet.create({
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 8,
  },
  loadingText: {
    ...typeStyles.body,
  },
  emptyText: {
    ...typeStyles.body,
    textAlign: 'center',
    fontStyle: 'italic',
    paddingVertical: 24,
  },
  membersList: {
    gap: 8,
    marginBottom: 16,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderRadius: 10,
  },
  memberInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  memberName: {
    ...typeStyles.body,
  },
  memberNameLead: {
    ...fontForWeight('sans', 600),
  },
  roleBadge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  roleBadgeText: {
    ...typeStyles.overline,
  },
  actionsContainer: {
    borderTopWidth: 1,
    paddingTop: 16,
    gap: 12,
  },
  actionLabel: {
    ...typeStyles.label,
    marginBottom: 8,
  },
  roleButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  onTeamActions: {
    flexDirection: 'row',
    gap: 8,
  },
});
