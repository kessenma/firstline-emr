// apps/mobile/src/components/admin/sections/clearTestData/ClearTestDataView.tsx
//
// Admin → Clear Test Data (admin parity M6e): the web section on the phone. Four tabs (Recent,
// Patient ID, Phone, Name), each patient as a card (D13) with Delete, which always asks first
// with the web's confirmation (D10). Same routes and rules as the web
// (utils/admin/clearTestData.ts). It names patients, so the dashboard holds the screen
// protection while it is open (D11, utils/patientNameScreens.ts).

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { AlertCircle, Clock, RefreshCw, Search, Trash2 } from 'lucide-react-native';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { Input } from '../../../ui/Input';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '../../shared';
import { PartTabs } from '../../shared/PartTabs';
import {
  CLEAR_TEST_DATA_WARNING,
  PATIENT_SEARCH_TABS,
  canSearch,
  deleteConfirmMessage,
  testPatientCreated,
  testPatientInitials,
  testPatientName,
  testPatientPhone,
  type PatientSearchType,
  type TestPatient,
} from '../../../../utils/admin/clearTestData';
import { useClearTestDataViewModel } from '../../../../viewModels/admin/useClearTestDataViewModel';

const TAB_WORDS: Record<Exclude<PatientSearchType, 'recent'>, { title: string; description: string }> = {
  id: { title: 'Search by Patient ID', description: 'Enter the unique patient identifier' },
  phone: { title: 'Search by Phone Number', description: 'Enter phone number (partial match supported)' },
  name: { title: 'Search by Name', description: 'Enter first name, last name, or both (partial match supported)' },
};

export const ClearTestDataView: React.FC = () => {
  const colors = useThemeColors();
  const vm = useClearTestDataViewModel();
  const recent = vm.searchType === 'recent';
  const list = recent ? vm.recentPatients : vm.searchResults;

  const renderItem = ({ item }: { item: TestPatient }) => {
    const name = testPatientName(item);
    return (
      <View
        style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
        testID={`test-patient-${item.id}`}
      >
        <View style={styles.cardHeader}>
          <View style={[styles.initials, { backgroundColor: colors.surfaceSecondary }]}>
            <Text style={[styles.initialsText, { color: colors.text }]}>{testPatientInitials(item)}</Text>
          </View>
          <Text style={[styles.name, { color: colors.text }]}>{name}</Text>
        </View>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>Phone: {testPatientPhone(item.phone)}</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>Status: {item.status || 'Unknown'}</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>Created: {testPatientCreated(item.createdAt)}</Text>
        <View style={styles.cardFooter}>
          <Button
            variant="destructive-quiet"
            size="sm"
            leftIcon={Trash2}
            onPress={() => vm.askDelete(item)}
            loading={vm.deletingId === item.id}
            disabled={!!vm.deletingId}
            accessibilityLabel={`Delete this test patient: ${name}`}
            testID={`delete-test-patient-${item.id}`}
          >
            Delete
          </Button>
        </View>
      </View>
    );
  };

  const searchForm = () => {
    if (recent) {
      return (
        <View style={styles.formHeader}>
          <View style={styles.flex}>
            <Text style={[styles.title, { color: colors.text }]}>Recently Created Patients</Text>
            <Text style={[styles.caption, { color: colors.textSecondary }]}>Last 10 patients added to the system</Text>
          </View>
          <Button variant="outline" size="sm" leftIcon={RefreshCw} onPress={vm.loadRecent} disabled={vm.loading}>
            Refresh
          </Button>
        </View>
      );
    }
    const words = TAB_WORDS[vm.searchType as Exclude<PatientSearchType, 'recent'>];
    const submit = () => void vm.search();
    return (
      <View style={styles.form}>
        <Text style={[styles.title, { color: colors.text }]}>{words.title}</Text>
        <Text style={[styles.caption, { color: colors.textSecondary }]}>{words.description}</Text>
        {vm.searchType === 'id' ? (
          <Input
            value={vm.inputs.patientId}
            onChangeText={t => vm.setInput('patientId', t)}
            placeholder="Enter patient ID (UUID)"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            onSubmitEditing={submit}
            accessibilityLabel="Patient ID"
            testID="clear-test-data-id"
          />
        ) : null}
        {vm.searchType === 'phone' ? (
          <Input
            value={vm.inputs.phoneNumber}
            onChangeText={t => vm.setInput('phoneNumber', t)}
            placeholder="Enter phone number"
            keyboardType="phone-pad"
            onSubmitEditing={submit}
            accessibilityLabel="Phone number"
            testID="clear-test-data-phone"
          />
        ) : null}
        {vm.searchType === 'name' ? (
          <>
            <Text style={[styles.label, { color: colors.text }]}>First Name</Text>
            <Input
              value={vm.inputs.firstName}
              onChangeText={t => vm.setInput('firstName', t)}
              placeholder="Enter first name"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={submit}
              accessibilityLabel="First name"
              testID="clear-test-data-first-name"
            />
            <Text style={[styles.label, { color: colors.text }]}>Last Name</Text>
            <Input
              value={vm.inputs.lastName}
              onChangeText={t => vm.setInput('lastName', t)}
              placeholder="Enter last name"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={submit}
              accessibilityLabel="Last name"
              testID="clear-test-data-last-name"
            />
          </>
        ) : null}
        <Button
          variant="primary"
          size="sm"
          leftIcon={Search}
          onPress={submit}
          loading={vm.loading}
          disabled={vm.loading || !canSearch(vm.searchType, vm.inputs)}
          testID="clear-test-data-search"
        >
          {vm.searchType === 'name' ? 'Search Patients' : 'Search'}
        </Button>
      </View>
    );
  };

  const results = () => {
    if (vm.loading && recent) return <LoadingState message="Loading patients..." style={styles.state} />;
    if (vm.loadError) {
      return (
        <ErrorState
          message={vm.loadError}
          onRetry={recent ? () => void vm.loadRecent() : () => void vm.search()}
          showDetails={false}
        />
      );
    }
    if (recent && list.length === 0) {
      return <EmptyState icon={Clock} title="No recent patients found" style={styles.state} />;
    }
    if (list.length === 0) return null;
    return (
      <View>
        {!recent ? <Text style={[styles.title, { color: colors.text }]}>Search Results ({list.length})</Text> : null}
        <FlashList data={list} renderItem={renderItem} keyExtractor={p => p.id} scrollEnabled={false} />
      </View>
    );
  };

  return (
    <View style={styles.container} testID="admin-clear-test-data">
      <View style={[styles.warning, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <AlertCircle size={18} color={colors.warningDark} />
        <Text style={[styles.body, styles.flex, { color: colors.text }]}>{CLEAR_TEST_DATA_WARNING}</Text>
      </View>
      <PartTabs parts={PATIENT_SEARCH_TABS} value={vm.searchType} onChange={vm.setSearchType} />
      <View style={styles.content}>
        {searchForm()}
        {vm.notice ? (
          <Text
            style={[styles.body, { color: vm.notice.ok ? colors.text : colors.error }]}
            accessibilityLiveRegion="polite"
            testID="clear-test-data-notice"
          >
            {vm.notice.text}
          </Text>
        ) : null}
        {results()}
      </View>
      <ConfirmDialog
        visible={!!vm.pendingDelete}
        variant="danger"
        title="Delete this test patient?"
        message={vm.pendingDelete ? deleteConfirmMessage(vm.pendingDelete) : ''}
        confirmLabel="Delete patient"
        cancelLabel="Cancel"
        loading={!!vm.deletingId}
        onConfirm={() => void vm.confirmDelete()}
        onCancel={vm.cancelDelete}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { paddingBottom: spacing.base, gap: spacing.md },
  content: { paddingHorizontal: spacing.base, gap: spacing.md },
  warning: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginHorizontal: spacing.base,
  },
  form: { gap: spacing.sm },
  formHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cardFooter: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.xs },
  initials: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  initialsText: { ...typeStyles.label },
  name: { ...typeStyles.cardTitle, flex: 1 },
  title: { ...typeStyles.cardTitle },
  label: { ...typeStyles.label },
  body: { ...typeStyles.body },
  caption: { ...typeStyles.caption },
  state: { flex: 0, minHeight: 0, paddingVertical: spacing.lg },
});

export default ClearTestDataView;
