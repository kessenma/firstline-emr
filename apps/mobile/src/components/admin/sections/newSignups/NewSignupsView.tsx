// apps/mobile/src/components/admin/sections/newSignups/NewSignupsView.tsx
// Main view component for New Signups section - uses shared UserCard and theme

import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Check, ChevronDown, FileText, MapPin } from 'lucide-react-native';
import { isClinician } from '@firstline/shared/user';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, typography, borderRadius } from '../../../../utils/theme';
import { useNewSignupsViewModel } from '../../../../viewModels/admin/useNewSignupsViewModel';
import { useAdminMedicalLicence } from '../../../../viewModels/admin/useAdminMedicalLicence';
import { useMissions } from '../../../../hooks/useMissions';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  UserCard,
  BulkActionBar,
  ConfirmDialog,
} from '../../shared';
import type { NewSignupUser } from '../../../../viewModels/admin/useNewSignupsViewModel';
import { FlashList } from '@shopify/flash-list';
import { denyConfirmMessage } from '../../../../utils/admin/denyConfirm';
import {
  NO_MISSION_LABEL,
  approveConfirmText,
  missionChoiceLabel,
  telegramStatusLine,
} from '../../../../utils/admin/userSections';
import { BottomSheet } from '../../../BottomSheet';
import { FullScreenMediaViewer } from '../../../ui/FullScreenMediaViewer';
import { thrownText } from '../../../../utils/apiFailure';

export default function NewSignupsView() {
  const colors = useThemeColors();
  const {
    users,
    isLoading,
    isRefreshing,
    isLoadingMore,
    hasMore,
    selectedUserIds,
    isAllSelected,
    error,
    refreshUsers,
    loadMore,
    toggleUserSelection,
    toggleSelectAll,
    clearSelection,
    approveUsers,
    denyUsers,
    telegramById,
  } = useNewSignupsViewModel();

  // Mission the approved people also join (web: the select beside "Approve Selected").
  const { missions } = useMissions();
  const [missionId, setMissionId] = useState<string | null>(null);
  const [missionPickerOpen, setMissionPickerOpen] = useState(false);
  const chosenMission = useMemo(
    () => missions.find(m => m.id === missionId) ?? null,
    [missions, missionId],
  );
  const missionLabel = chosenMission ? missionChoiceLabel(chosenMission) : null;

  // Medical licences of a clinician who signed up (web: "View License").
  const {
    openFor: licenceFor,
    items: licenceItems,
    loading: licenceLoading,
    error: licenceError,
    open: openLicenceFor,
    close: closeLicence,
    refresh: refreshLicence,
  } = useAdminMedicalLicence();
  const openLicence = (user: NewSignupUser) => {
    void openLicenceFor(user.id, `${user.firstName} ${user.lastName}`);
  };
  React.useEffect(() => {
    if (licenceFor && !licenceLoading && licenceError) {
      Alert.alert(licenceFor.name, licenceError);
      closeLicence();
    }
  }, [licenceFor, licenceLoading, licenceError, closeLicence]);

  const [isProcessing, setIsProcessing] = useState(false);

  // Confirmation dialog state
  const [confirmDialog, setConfirmDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
    variant: 'success' | 'danger';
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  }>({
    visible: false,
    title: '',
    message: '',
    variant: 'success',
    confirmLabel: '',
    onConfirm: async () => {},
  });

  const closeDialog = () =>
    setConfirmDialog(prev => ({ ...prev, visible: false }));

  // Single user approve
  const handleApproveSingle = (user: NewSignupUser) => {
    setConfirmDialog({
      visible: true,
      title: 'Confirm Approval',
      message: approveConfirmText(1, `${user.firstName} ${user.lastName}`, missionLabel),
      variant: 'success',
      confirmLabel: 'Approve',
      onConfirm: async () => {
        setIsProcessing(true);
        try {
          await approveUsers([user.id], missionId);
        } catch (err) {
          Alert.alert("Couldn't approve", thrownText(err, 'Failed to approve users'));
        } finally {
          setIsProcessing(false);
          closeDialog();
        }
      },
    });
  };

  // Single user deny
  const handleDenySingle = (user: NewSignupUser) => {
    setConfirmDialog({
      visible: true,
      title: 'Confirm Denial',
      message: denyConfirmMessage({ name: `${user.firstName} ${user.lastName}` }),
      variant: 'danger',
      confirmLabel: 'Deny',
      onConfirm: async () => {
        setIsProcessing(true);
        try {
          await denyUsers([user.id]);
        } finally {
          setIsProcessing(false);
          closeDialog();
        }
      },
    });
  };

  // Bulk approve
  const handleApproveSelected = () => {
    if (selectedUserIds.length === 0) return;
    setConfirmDialog({
      visible: true,
      title: 'Confirm Approval',
      message: approveConfirmText(selectedUserIds.length, null, missionLabel),
      variant: 'success',
      confirmLabel: `Approve (${selectedUserIds.length})`,
      onConfirm: async () => {
        setIsProcessing(true);
        try {
          await approveUsers(selectedUserIds, missionId);
        } catch (err) {
          Alert.alert("Couldn't approve", thrownText(err, 'Failed to approve users'));
        } finally {
          setIsProcessing(false);
          closeDialog();
        }
      },
    });
  };

  // Bulk deny
  const handleDenySelected = () => {
    if (selectedUserIds.length === 0) return;
    setConfirmDialog({
      visible: true,
      title: 'Confirm Denial',
      message: denyConfirmMessage({ count: selectedUserIds.length }),
      variant: 'danger',
      confirmLabel: `Deny (${selectedUserIds.length})`,
      onConfirm: async () => {
        setIsProcessing(true);
        try {
          await denyUsers(selectedUserIds);
        } finally {
          setIsProcessing(false);
          closeDialog();
        }
      },
    });
  };

  // Handle load more
  const handleLoadMore = () => {
    if (hasMore && !isLoadingMore && !isLoading) {
      loadMore();
    }
  };

  // Render item using shared UserCard
  const renderItem = ({ item }: { item: NewSignupUser }) => {
    const telegram = telegramStatusLine(telegramById[item.id]);
    const opening = licenceLoading && licenceFor?.userId === item.id;
    return (
      <UserCard
        user={item}
        showCheckbox
        selected={selectedUserIds.includes(item.id)}
        onSelect={() => toggleUserSelection(item.id)}
        details={telegram ? [telegram] : undefined}
        actions={[
          ...(isClinician(item.accountType)
            ? [
                <TouchableOpacity
                  key="licence"
                  onPress={() => openLicence(item)}
                  disabled={opening}
                  accessibilityRole="button"
                  accessibilityLabel={`View medical licence of ${item.firstName} ${item.lastName}`}
                  style={[styles.actionButton, styles.licenceButton, { borderColor: colors.border }]}
                >
                  {opening ? (
                    <ActivityIndicator size="small" color={colors.text} />
                  ) : (
                    <View style={styles.licenceLabel}>
                      <FileText size={14} color={colors.text} />
                      <Text style={[styles.actionButtonText, { color: colors.text }]}>Licence</Text>
                    </View>
                  )}
                </TouchableOpacity>,
              ]
            : []),
          <TouchableOpacity
            key="approve"
            onPress={() => handleApproveSingle(item)}
            disabled={isProcessing}
            style={[
              styles.actionButton,
              { backgroundColor: colors.success + '15' },
            ]}
          >
            <Text style={[styles.actionButtonText, { color: colors.success }]}>
              Approve
            </Text>
          </TouchableOpacity>,
          <TouchableOpacity
            key="deny"
            onPress={() => handleDenySingle(item)}
            disabled={isProcessing}
            style={[
              styles.actionButton,
              { backgroundColor: colors.error + '15' },
            ]}
          >
            <Text style={[styles.actionButtonText, { color: colors.error }]}>
              Deny
            </Text>
          </TouchableOpacity>,
        ]}
      />
    );
  };

  // Select all header, and the mission approved people also join
  const renderHeader = () => {
    if (users.length === 0) return null;

    return (
      <View>
        <TouchableOpacity
          style={[styles.missionRow, { borderColor: colors.border, backgroundColor: colors.surface }]}
          onPress={() => setMissionPickerOpen(true)}
          disabled={isProcessing}
          accessibilityRole="button"
          accessibilityLabel={`Mission on approve: ${missionLabel ?? NO_MISSION_LABEL}`}
          accessibilityHint="Choose a mission the approved people also join"
        >
          <MapPin size={16} color={colors.textSecondary} />
          <View style={styles.missionText}>
            <Text style={[styles.missionCaption, { color: colors.textSecondary }]}>
              Mission on approve
            </Text>
            <Text style={[styles.missionValue, { color: colors.text }]} numberOfLines={1}>
              {missionLabel ?? NO_MISSION_LABEL}
            </Text>
          </View>
          <ChevronDown size={18} color={colors.textSecondary} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.selectAllRow}
          onPress={toggleSelectAll}
          disabled={isProcessing}
        >
          <View
            style={[
              styles.selectAllCheckbox,
              {
                backgroundColor: isAllSelected ? colors.primary : 'transparent',
                borderColor: isAllSelected ? colors.primary : colors.border,
              },
            ]}
          />
          <Text style={[styles.selectAllText, { color: colors.text }]}>
            {isAllSelected ? 'Deselect All' : 'Select All'} ({users.length})
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderMissionChoice = (id: string | null, label: string) => {
    const chosen = missionId === id;
    return (
      <TouchableOpacity
        key={id ?? 'none'}
        style={[styles.choiceRow, { borderBottomColor: colors.border }]}
        onPress={() => {
          setMissionId(id);
          setMissionPickerOpen(false);
        }}
        accessibilityRole="radio"
        accessibilityState={{ checked: chosen }}
      >
        <Text style={[styles.choiceText, { color: colors.text }]}>{label}</Text>
        {chosen ? <Check size={18} color={colors.primary} /> : null}
      </TouchableOpacity>
    );
  };

  // Footer loading indicator
  const renderFooter = () => {
    if (!isLoadingMore) return null;

    return (
      <View style={styles.footerLoader}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text
          style={[styles.footerLoaderText, { color: colors.textSecondary }]}
        >
          Loading more...
        </Text>
      </View>
    );
  };

  // Loading state
  if (isLoading && users.length === 0) {
    return <LoadingState message="Loading new signups..." />;
  }

  // Error state
  if (error && !isLoading && users.length === 0) {
    return (
      <ErrorState
        message="Failed to load new signups"
        error={error}
        onRetry={refreshUsers}
      />
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Select All */}
      {renderHeader()}

      {/* User list */}
      <FlashList
        data={users}
        renderItem={renderItem}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.listContent}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refreshUsers}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={
          <EmptyState
            title="No New Signups"
            message="There are no pending user signups at this time."
          />
        }
        ListFooterComponent={renderFooter}
      />

      {/* Bulk action bar */}
      <BulkActionBar
        selectedCount={selectedUserIds.length}
        totalCount={users.length}
        onClear={clearSelection}
        actions={[
          {
            label: 'Approve',
            onPress: handleApproveSelected,
            variant: 'primary',
            disabled: isProcessing,
          },
          {
            label: 'Deny',
            onPress: handleDenySelected,
            variant: 'danger',
            disabled: isProcessing,
          },
        ]}
      />

      {/* Confirmation dialog */}
      <ConfirmDialog
        visible={confirmDialog.visible}
        title={confirmDialog.title}
        message={confirmDialog.message}
        variant={confirmDialog.variant}
        confirmLabel={confirmDialog.confirmLabel}
        loading={isProcessing}
        onConfirm={confirmDialog.onConfirm}
        onCancel={closeDialog}
      />

      {/* Mission the approved people also join */}
      <BottomSheet
        visible={missionPickerOpen}
        onClose={() => setMissionPickerOpen(false)}
        title="Mission on approve"
        snapPoint={60}
        showHandle
        showCloseButton
      >
        <Text style={[styles.pickerNote, { color: colors.textSecondary }]}>
          People you approve are also added to this mission.
        </Text>
        {renderMissionChoice(null, NO_MISSION_LABEL)}
        {missions.map(m => renderMissionChoice(m.id, missionChoiceLabel(m)))}
      </BottomSheet>

      {/* Medical licences */}
      <FullScreenMediaViewer
        visible={!!licenceFor && licenceItems.length > 0}
        items={licenceItems}
        onClose={closeLicence}
        onRequestRefresh={(_item, index) => refreshLicence(index)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.xl,
  },
  selectAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  selectAllCheckbox: {
    width: 20,
    height: 20,
    borderRadius: borderRadius.sm,
    borderWidth: 2,
  },
  selectAllText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  actionButton: {
    flex: 1,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    alignItems: 'center',
  },
  actionButtonText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
  },
  licenceButton: {
    borderWidth: 1,
  },
  licenceLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  missionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.base,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  missionText: {
    flex: 1,
  },
  missionCaption: {
    fontSize: typography.fontSize.xs,
    lineHeight: Math.round(typography.fontSize.xs * 1.25),
  },
  missionValue: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
    fontWeight: typography.fontWeight.semibold,
  },
  pickerNote: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
    marginBottom: spacing.sm,
  },
  choiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  choiceText: {
    flex: 1,
    fontSize: typography.fontSize.base,
    lineHeight: Math.round(typography.fontSize.base * 1.25),
  },
  footerLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
  footerLoaderText: {
    fontSize: typography.fontSize.sm,
  },
});
