// apps/mobile/src/components/admin/sections/missionRequests/MissionRequestsView.tsx
// Mission Join Requests on the phone (docs/features/admin-parity, M3): counts, search and a
// status filter over the synced requests, and a sheet to approve or deny one with a note.
// The web's table is a list of cards here (D13).
// Docs: https://docs.firstline.care/admin/missions/

import React, { useCallback, useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle, Clock, Search, X, XCircle } from 'lucide-react-native';
import { missionRequestUserName } from '@firstline/shared/admin';
import { accountTypeWord } from '@firstline/shared/patient';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../../utils/theme';
import { EmptyState, ErrorState, LoadingState } from '../../shared';
import { FormFooter, FormLayout } from '../../../form/FormLayout';
import { Button } from '../../../ui/Button';
import {
  MISSION_REQUEST_FILTERS,
  UNKNOWN_MISSION,
  emptyListMessage,
  requestDay,
  type MissionRequestStatus,
  type ReviewAction,
} from '../../../../utils/admin/missionRequests';
import {
  useMissionRequestsViewModel,
  type MissionRequestItem,
} from '../../../../viewModels/admin/useMissionRequestsViewModel';

const line = (size: number) => Math.round(size * 1.3);

export function MissionRequestsView() {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const vm = useMissionRequestsViewModel();

  const [reviewing, setReviewing] = useState<{ request: MissionRequestItem; action: ReviewAction } | null>(null);
  const [notes, setNotes] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);

  const openReview = useCallback((request: MissionRequestItem, action: ReviewAction) => {
    setNotes('');
    setReviewError(null);
    setReviewing({ request, action });
  }, []);

  const closeReview = useCallback(() => {
    setReviewing(null);
    setNotes('');
    setReviewError(null);
  }, []);

  const { review } = vm;
  const confirmReview = useCallback(async () => {
    if (!reviewing) return;
    const outcome = await review(reviewing.request.id, reviewing.action, notes);
    if (!outcome.ok) {
      setReviewError(outcome.message);
      return;
    }
    const done = reviewing.action === 'approve' ? 'approved' : 'denied';
    closeReview();
    Alert.alert('Done', `Request ${done}.`);
  }, [reviewing, notes, review, closeReview]);

  const statusLook = useCallback(
    (status: string) => {
      switch (status) {
        case 'pending':
          return { label: 'Pending', color: colors.warning, Icon: Clock };
        case 'approved':
          return { label: 'Approved', color: colors.success, Icon: CheckCircle };
        case 'denied':
          return { label: 'Denied', color: colors.error, Icon: XCircle };
        default:
          return { label: status, color: colors.textSecondary, Icon: Clock };
      }
    },
    [colors],
  );

  const renderItem = useCallback(
    ({ item }: { item: MissionRequestItem }) => {
      const look = statusLook(item.status);
      const name = missionRequestUserName(item) || 'Unknown person';
      const busy = vm.processingId === item.id;
      return (
        <View
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          testID={`mission-request-${item.id}`}
        >
          <View style={styles.cardTop}>
            <View style={styles.flex}>
              <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
              {item.userEmail ? (
                <Text style={[styles.small, { color: colors.textSecondary }]}>{item.userEmail}</Text>
              ) : null}
              {item.userAccountType ? (
                <Text style={[styles.small, { color: colors.textSecondary }]}>
                  {accountTypeWord(item.userAccountType)}
                </Text>
              ) : null}
            </View>
            <View style={[styles.badge, { backgroundColor: look.color + '20' }]}>
              <look.Icon size={12} color={look.color} />
              <Text style={[styles.badgeText, { color: look.color }]}>{look.label}</Text>
            </View>
          </View>

          <View style={[styles.missionBox, { borderColor: colors.border }]}>
            <Text style={[styles.small, { color: colors.textSecondary }]}>Wants to join</Text>
            <Text style={[styles.missionName, { color: colors.text }]}>
              {item.missionName || UNKNOWN_MISSION}
            </Text>
            {item.missionCountry ? (
              <Text style={[styles.small, { color: colors.textSecondary }]}>{item.missionCountry}</Text>
            ) : null}
          </View>

          <Text style={[styles.small, { color: colors.textSecondary }]}>
            Requested {requestDay(item.createdAt) || 'on an unknown day'}
          </Text>
          {item.reviewNotes ? (
            <Text style={[styles.small, { color: colors.text }]}>Note: {item.reviewNotes}</Text>
          ) : null}
          {item.waitingForSync ? (
            <Text style={[styles.small, { color: colors.textSecondary }]}>
              Saved on the server. Waiting to sync.
            </Text>
          ) : null}

          {item.status === 'pending' ? (
            <View style={styles.actions}>
              <Button
                variant="outline"
                leftIcon={CheckCircle}
                onPress={() => openReview(item, 'approve')}
                disabled={busy}
                style={styles.flex}
                accessibilityLabel={`Approve the request from ${name}`}
              >
                Approve
              </Button>
              <Button
                variant="destructive-quiet"
                leftIcon={XCircle}
                onPress={() => openReview(item, 'deny')}
                disabled={busy}
                style={styles.flex}
                accessibilityLabel={`Deny the request from ${name}`}
              >
                Deny
              </Button>
            </View>
          ) : null}
        </View>
      );
    },
    [colors, statusLook, openReview, vm.processingId],
  );

  if (vm.isLoading) return <LoadingState message="Loading join requests..." />;
  if (vm.error) return <ErrorState message={vm.error} onRetry={() => void vm.refetch()} />;

  const countCards: { status: MissionRequestStatus; label: string }[] = [
    { status: 'pending', label: 'Pending' },
    { status: 'approved', label: 'Approved' },
    { status: 'denied', label: 'Denied' },
  ];

  const header = (
    <View style={styles.header}>
      <View style={styles.counts}>
        {countCards.map(({ status, label }) => {
          const look = statusLook(status);
          const selected = vm.filter === status;
          return (
            <TouchableOpacity
              key={status}
              style={[
                styles.countCard,
                { borderColor: selected ? look.color : colors.border, backgroundColor: look.color + '12' },
              ]}
              onPress={() => vm.setFilter(selected ? 'all' : status)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${label}: ${vm.counts[status]}`}
            >
              <Text style={[styles.countNumber, { color: look.color }]}>{vm.counts[status]}</Text>
              <Text style={[styles.small, { color: colors.textSecondary }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={[styles.searchBox, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <Search size={16} color={colors.textSecondary} />
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          value={vm.searchTerm}
          onChangeText={vm.setSearchTerm}
          placeholder="Search by name, email, or mission"
          placeholderTextColor={colors.placeholder}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Search join requests"
        />
        {vm.searchTerm ? (
          <TouchableOpacity onPress={() => vm.setSearchTerm('')} accessibilityLabel="Clear the search">
            <X size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.filters}>
        {MISSION_REQUEST_FILTERS.map(({ value, label }) => {
          const selected = vm.filter === value;
          return (
            <TouchableOpacity
              key={value}
              style={[
                styles.filterPill,
                {
                  borderColor: selected ? colors.primary : colors.border,
                  backgroundColor: selected ? colors.primary : colors.surface,
                },
              ]}
              onPress={() => vm.setFilter(value)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.filterText, { color: selected ? colors.primaryForeground : colors.text }]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const reviewed = reviewing?.request;
  const approving = reviewing?.action === 'approve';

  return (
    <View style={styles.container}>
      {header}
      <FlashList
        data={vm.requests}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        scrollEnabled={false}
        ListEmptyComponent={
          <EmptyState
            title="No mission join requests found"
            message={emptyListMessage(vm.filter, vm.searchTerm.trim().length > 0)}
            style={styles.empty}
          />
        }
      />

      <Modal
        visible={!!reviewing}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={closeReview}
      >
        <View style={[styles.modal, { backgroundColor: colors.background }]}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              {approving ? 'Approve' : 'Deny'} Mission Join Request
            </Text>
            <TouchableOpacity onPress={closeReview} accessibilityLabel="Close">
              <X size={24} color={colors.text} />
            </TouchableOpacity>
          </View>
          <FormLayout
            contentContainerStyle={styles.modalBody}
            bottomInset={insets.bottom}
            error={reviewError}
            footer={
              <FormFooter
                onCancel={closeReview}
                onSubmit={() => void confirmReview()}
                submitLabel={approving ? 'Confirm Approval' : 'Confirm Denial'}
                submitting={!!reviewed && vm.processingId === reviewed.id}
                submitTestID="mission-request-confirm"
              />
            }
          >
            {reviewed ? (
              <>
                <View style={[styles.detailBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={[styles.name, { color: colors.text }]}>
                    {missionRequestUserName(reviewed) || 'Unknown person'}
                  </Text>
                  {reviewed.userEmail ? (
                    <Text style={[styles.small, { color: colors.textSecondary }]}>{reviewed.userEmail}</Text>
                  ) : null}
                  {reviewed.userAccountType ? (
                    <Text style={[styles.small, { color: colors.textSecondary }]}>
                      {accountTypeWord(reviewed.userAccountType)}
                    </Text>
                  ) : null}
                </View>
                <View style={[styles.detailBox, { borderColor: colors.border }]}>
                  <Text style={[styles.small, { color: colors.textSecondary }]}>Requesting to join:</Text>
                  <Text style={[styles.missionName, { color: colors.text }]}>
                    {reviewed.missionName || UNKNOWN_MISSION}
                  </Text>
                  {reviewed.missionCountry ? (
                    <Text style={[styles.small, { color: colors.textSecondary }]}>{reviewed.missionCountry}</Text>
                  ) : null}
                </View>
                <Text style={[styles.label, { color: colors.text }]}>Notes (optional)</Text>
                <TextInput
                  style={[styles.notes, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Add any notes..."
                  placeholderTextColor={colors.placeholder}
                  multiline
                  numberOfLines={3}
                  accessibilityLabel="Notes"
                />
                <Text style={[styles.small, { color: colors.textSecondary }]}>
                  {approving
                    ? 'Approving will add this user to the mission and its group chat. They get a notice, with your note.'
                    : 'They get a notice that the request was denied, with your note.'}
                </Text>
              </>
            ) : null}
          </FormLayout>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingHorizontal: spacing.base, paddingBottom: spacing.base },
  flex: { flex: 1 },
  header: { gap: spacing.md, marginBottom: spacing.md },
  counts: { flexDirection: 'row', gap: spacing.sm },
  countCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  countNumber: {
    fontSize: typography.fontSize.xl,
    lineHeight: line(typography.fontSize.xl),
    fontWeight: typography.fontWeight.bold,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  searchInput: { flex: 1, fontSize: typography.fontSize.base, paddingVertical: spacing.sm },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  filterPill: {
    borderWidth: 1,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    minHeight: 32,
    justifyContent: 'center',
  },
  filterText: { fontSize: typography.fontSize.sm, lineHeight: line(typography.fontSize.sm) },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  name: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
    fontWeight: typography.fontWeight.semibold,
  },
  small: { fontSize: typography.fontSize.sm, lineHeight: line(typography.fontSize.sm) },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: borderRadius.full,
  },
  badgeText: { fontSize: typography.fontSize.xs, lineHeight: line(typography.fontSize.xs), fontWeight: typography.fontWeight.semibold },
  missionBox: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.sm },
  missionName: {
    fontSize: typography.fontSize.base,
    lineHeight: line(typography.fontSize.base),
    fontWeight: typography.fontWeight.medium,
  },
  actions: { flexDirection: 'row', gap: spacing.sm },
  empty: { flex: 0, minHeight: 0, paddingVertical: spacing.xl },
  modal: { flex: 1 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.base,
    gap: spacing.sm,
  },
  modalTitle: {
    flex: 1,
    fontSize: typography.fontSize.lg,
    lineHeight: line(typography.fontSize.lg),
    fontWeight: typography.fontWeight.bold,
  },
  modalBody: { paddingHorizontal: spacing.base, gap: spacing.md, paddingBottom: spacing.xl },
  detailBox: { borderWidth: 1, borderRadius: borderRadius.md, padding: spacing.md, gap: 2 },
  label: { fontSize: typography.fontSize.sm, lineHeight: line(typography.fontSize.sm), fontWeight: typography.fontWeight.medium },
  notes: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    minHeight: 88,
    textAlignVertical: 'top',
    fontSize: typography.fontSize.base,
  },
});

export default MissionRequestsView;
