// apps/mobile/src/screens/patient-dashboard/PatientDashboardScreenView.tsx
// View component for patient dashboard screen - handles UI rendering

import React, { useState } from 'react';
import { shown } from '../../i18n/words';
import { t } from '@firstline/shared/i18n';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search, X, AlertCircle, RotateCcw, SlidersHorizontal, CloudDownload, CloudUpload, Globe, Info } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { MobilePatientDashboardTable } from '../../components/MobilePatientDashboardTable';
import { PatientMobileActions, type ActionSheet } from '../../components/PatientMobileActions';
import { TabletPatientTable } from '../../components/tablet/TabletPatientTable';
import { FilterSheet } from '../../components/dashboard-filters';
import { usePatientDashboardViewModel } from './usePatientDashboardViewModel';
import { useDeviceType } from '../../hooks/useDeviceType';
import {
  spacing,
  borderRadius,
  typography,
  shadows,
} from '../../utils/theme';
import { useThemeColors } from '../../contexts/ThemeContext';
import { DemoHeaderMark } from '../../components/demo/DemoHeaderMark';
import { AddDemoPatients, useAddDemoPatients } from '../../components/demo/AddDemoPatients';
import { demoPatientsPlace } from '../../utils/demoPatientsPlace';
import { androidStatusBarInset } from '../../utils/statusBarInset';
import { useBottomChromeInset } from '../../hooks/useBottomChrome';
import { CHROME_MAX_FONT_SCALE, wordFitFontScale } from '../../utils/textScale';

/** The filter, help and refresh buttons beside the title (3 x 40 pt, gaps, title margin). */
const HEADER_BUTTONS_WIDTH = 3 * 40 + 3 * spacing.sm;
/** The stat cards' big numbers: fixed chrome like the rest of the header. */
const STAT_NUMBER_MAX_FONT_SCALE = CHROME_MAX_FONT_SCALE;
import type { PatientWithMessages } from '../../types/patient';
import { useAuth } from '../../contexts/AuthContext';
import { canChangePatientSpecialties } from '@firstline/shared/care-team';
import { useSyncStatus } from '../../hooks/powersync';
import { useChartAccess } from '../../hooks/useChartAccess';
import { RequestChartAccessSheet } from '../../components/patient-chart/RequestChartAccessSheet';
import { DashboardHelpSheet } from './DashboardHelpSheet';
import { CLEARED_STATUS, ClearingPlanSheet, canClear, type ClearingTarget } from '../../components/my-cases/ClearingPlanSheet';
import { SURGERY_MODULE, useModule } from '../../hooks/useModule';
import { useStatusSet } from '../../hooks/useStatusSet';
import { useMissionPhrases } from '../../hooks/useMissionPhrases';
import { useMedGemmaRefresh } from '../../hooks/useLookFirst';
import { dashboardActiveCount } from '../../utils/patientStatusRules';
import { initialsOf } from '@firstline/shared/my-cases';
import { accountTypeWord } from '@firstline/shared/patient';
import { typeStyles, tabularNums } from '../../theme/typography';

export const PatientDashboardScreenView: React.FC = () => {
  const colors = useThemeColors();
  // Android draws edge to edge and SafeAreaView is a plain View there: without this the
  // title sits under the status bar. 0 on iPhone.
  const statusBarInset = androidStatusBarInset(Platform.OS, useSafeAreaInsets().top);
  const bottomInset = useBottomChromeInset({ insideSafeAreaView: true });
  const { user } = useAuth();
  const navigation = useNavigation();
  const { isTablet } = useDeviceType();
  const viewModel = usePatientDashboardViewModel();
  const { isConnecting, isDownloading, isUploading } = useSyncStatus({ pollInterval: 3000, enableDetailedLogging: false });
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [activePatientId, setActivePatientId] = useState<string | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<PatientWithMessages | null>(null);
  const [showActions, setShowActions] = useState(false);
  const [initialSheet, setInitialSheet] = useState<ActionSheet | null>(null);
  const [helpSheetVisible, setHelpSheetVisible] = useState(false);
  const [blockedAccess, setBlockedAccess] = useState<{
    patient: PatientWithMessages;
    message: string | null;
  } | null>(null);
  const checkChartAccess = useChartAccess();

  const isSyncing = isDownloading || isUploading;

  const {
    patients,
    filteredPatients,
    lookFirstIds,
    isLoading,
    error,
    filters,
    activeFilterCount,
    availableHospitals,
    missions,
    conflictCount,
    updateFilters,
    clearFilters,
    refreshPatients,
    updatePatientStatus,
    updatePatientHospital,
    updatePatientPriority: savePriority,
    updatePatientNotes,
    updatePatientSpecialties: saveSpecialties,
    takeCaseOffline,
  } = viewModel;

  // After a triage save MedGemma's answers are read again (the look-first mark goes once a
  // patient has a priority or a specialty; a suggestion once it has a specialty).
  const refreshMedGemma = useMedGemmaRefresh();
  const updatePatientPriority = async (patientId: string, priority: string) => {
    await savePriority(patientId, priority);
    refreshMedGemma();
  };
  const updatePatientSpecialties = async (patientId: string, specialties: string[]) => {
    await saveSpecialties(patientId, specialties);
    refreshMedGemma();
  };
  const onDemoPatientsAdded = () => {
    void refreshPatients();
    refreshMedGemma();
  };
  // Held here, not in the strip: the strip moves into the card list once patients arrive.
  const demoPatients = useAddDemoPatients({ onAdded: onDemoPatientsAdded });

  // Only triage, coordinators and admins get the specialty picker; for
  // everyone else no handler is passed and the button stays hidden.
  const canChangeSpecialty = canChangePatientSpecialties(user);

  // My cases Q41: a triage account marking a patient Pre-Op / Cleared is asked for the planned
  // operation and minutes (both optional), as on the web dashboard. The sheet is the surgery
  // module's (org-modules seam).
  const surgeryOn = useModule(SURGERY_MODULE);
  const statusSet = useStatusSet();
  // The empty state names missions in the organisation's word (Program for a telehealth visitor).
  const missionWords = useMissionPhrases();
  const [clearing, setClearing] = useState<ClearingTarget | null>(null);
  const changeStatus = async (patientId: string, status: string) => {
    const before = patients.find((p) => String(p.id) === String(patientId));
    await updatePatientStatus(patientId, status);
    if (surgeryOn && status === CLEARED_STATUS && before?.status !== CLEARED_STATUS && canClear(user?.accountType)) {
      setClearing({ patientId: String(patientId), label: initialsOf(before?.firstName ?? '', before?.lastName ?? '') });
    }
  };

  // Opening a chart is gated by specialty and care-team membership — the same
  // shared rule the web app uses. Mobile previously had no check at all.
  const openChart = (patient: PatientWithMessages, initialTab?: string) => {
    setActivePatientId(patient.id);
    // @ts-ignore - navigation types
    navigation.navigate('PatientChart', {
      patientId: patient.id,
      ...(initialTab ? { initialTab } : {}),
    });
    setTimeout(() => setActivePatientId(null), 1000);
  };

  const guardChart = (patient: PatientWithMessages, initialTab?: string) => {
    const access = checkChartAccess(patient);
    if (!access.allowed) {
      setBlockedAccess({ patient, message: access.message });
      return;
    }
    openChart(patient, initialTab);
  };

  const handlePatientPress = async (patient: PatientWithMessages) => {
    guardChart(patient);
  };

  // Tablet cell tap handler — name navigates to chart, action columns open sheets
  const handleCellPress = (patient: PatientWithMessages, columnKey: string) => {
    const sheetMap: Record<string, ActionSheet> = {
      status: 'status',
      hospital_name: 'status', // hospital is inside the status sheet
      priority: 'priority',
      specialty: 'specialty',
      triage_note: 'notes',
    };
    const sheet = sheetMap[columnKey];
    // Only triage, coordinators and admins change specialties: for anyone
    // else the specialty cell is read-only.
    if (sheet === 'specialty' && !canChangeSpecialty) return;
    if (sheet) {
      setSelectedPatient(patient);
      setInitialSheet(sheet);
      setShowActions(true);
    } else {
      // name + all other columns navigate to chart
      handlePatientPress(patient);
    }
  };

  const handleOpenChat = (patient: PatientWithMessages) => {
    if (!patient.hasTelegram) return;
    // Deep-links straight into the chart, so it needs the same gate.
    guardChart(patient, 'messaging');
  };

  const handleSearchChange = (text: string) => {
    updateFilters({ search: text });
  };

  // No patients at all: the empty state replaces the list (and with it the list's header).
  const showsEmptyState = !error && !isLoading && patients.length === 0;
  const stripPlace = demoPatientsPlace({ isTablet, showsEmptyState });

  // The header stays above the list, so its text is capped (Q69): at the largest sizes on an
  // iPhone SE it used to fill the screen and break "Dashboard" mid-word. The list keeps the
  // full system size.
  const { width: windowWidth } = useWindowDimensions();
  const titleWidth = windowWidth - 2 * spacing.base - HEADER_BUTTONS_WIDTH;
  const statLabelWidth =
    (windowWidth - 2 * spacing.base - 2 * spacing.md) / 3 - 2 * spacing.md;
  // The middle count follows the status set: in surgery (surgical), in care (telehealth).
  const activeCount = dashboardActiveCount(statusSet);
  const statLabelScale = wordFitFontScale(
    `${activeCount.label} Patients Urgent`,
    typography.fontSize.sm,
    statLabelWidth,
    CHROME_MAX_FONT_SCALE,
  );

  const getPageTitle = () => {
    if (filters.showFollowUps) return t('Patient Follow-Ups');
    if (filters.showUnassignedSpecialty) return t('Unassigned Specialty');
    if (filters.viewMode === 'discharged') return t('Discharged Patients');
    if (filters.viewMode === 'all') return t('All Patients');
    return t('Patient Dashboard');
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background, paddingTop: statusBarInset }]}
    >
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={styles.headerTop}>
            <View style={styles.titleBlock}>
              <Text
                style={[styles.title, { color: colors.text }]}
                maxFontSizeMultiplier={wordFitFontScale(
                  getPageTitle(),
                  typography.fontSize.xxxl,
                  titleWidth,
                  CHROME_MAX_FONT_SCALE,
                )}
                accessibilityRole="header"
              >
                {getPageTitle()}
              </Text>
              {/* The demo mark (only while the demo banner is closed) beside the subtitle. */}
              <View style={styles.subtitleRow}>
                <Text
                  style={[styles.subtitle, { color: colors.textSecondary }]}
                  maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                >
                  {accountTypeWord(user?.accountType)
                    ? t('{accountType} Portal', { accountType: shown(accountTypeWord(user?.accountType)) })
                    : t('Medical Portal')}
                </Text>
                <DemoHeaderMark />
              </View>
            </View>
            <View style={styles.headerButtons}>
              {/* Filter button with badge */}
              <TouchableOpacity
                style={[styles.filterButton, { backgroundColor: colors.secondary }]}
                onPress={() => setFilterSheetVisible(true)}
              >
                <SlidersHorizontal size={20} color={colors.text} />
                {activeFilterCount > 0 && (
                  <View style={[styles.filterBadge, { backgroundColor: colors.primary }]}>
                    <Text style={[styles.filterBadgeText, { color: colors.primaryForeground }]}>
                      {activeFilterCount}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
              {/* How this dashboard works */}
              <TouchableOpacity
                style={[styles.refreshButton, { backgroundColor: colors.secondary }]}
                onPress={() => setHelpSheetVisible(true)}
                accessibilityLabel="How this dashboard works"
              >
                <Info size={20} color={colors.text} />
              </TouchableOpacity>
              {/* Refresh button */}
              <TouchableOpacity
                style={[styles.refreshButton, { backgroundColor: colors.secondary }]}
                onPress={refreshPatients}
                disabled={isLoading}
              >
                <RotateCcw
                  size={20}
                  color={
                    isLoading
                      ? colors.textTertiary
                      : colors.text
                  }
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Quick Stats */}
          <View style={styles.statsContainer}>
            <View style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statNumber, { color: colors.text }]} maxFontSizeMultiplier={STAT_NUMBER_MAX_FONT_SCALE}>{filteredPatients.length}</Text>
              <Text
                style={[styles.statLabel, { color: colors.textSecondary }]}
                maxFontSizeMultiplier={statLabelScale}
              >
                {filteredPatients.length !== patients.length
                  ? `of ${patients.length}`
                  : 'Patients'}
              </Text>
            </View>
            <View style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statNumber, { color: colors.text }]} maxFontSizeMultiplier={STAT_NUMBER_MAX_FONT_SCALE}>
                {
                  filteredPatients.filter(
                    p => p.status === activeCount.status,
                  ).length
                }
              </Text>
              <Text
                style={[styles.statLabel, { color: colors.textSecondary }]}
                maxFontSizeMultiplier={statLabelScale}
              >
                {activeCount.label}
              </Text>
            </View>
            <View style={[styles.statCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statNumber, { color: colors.text }]} maxFontSizeMultiplier={STAT_NUMBER_MAX_FONT_SCALE}>
                {
                  filteredPatients.filter(
                    p => p.priority === 'Urgent' || p.priority === 'Emergency',
                  ).length
                }
              </Text>
              <Text
                style={[styles.statLabel, { color: colors.textSecondary }]}
                maxFontSizeMultiplier={statLabelScale}
              >
                Urgent
              </Text>
            </View>
          </View>

          {/* Search Bar */}
          <View style={[styles.searchContainer, { backgroundColor: colors.backgroundSecondary, borderColor: colors.border }]}>
            <Search size={20} color={colors.textTertiary} />
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search patients..."
              maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
              placeholderTextColor={colors.placeholder}
              value={filters.search}
              onChangeText={handleSearchChange}
            />
            {filters.search.length > 0 && (
              <TouchableOpacity
                onPress={() => handleSearchChange('')}
                style={styles.searchClear}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel="Clear search"
              >
                <X size={16} color={colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Demo visitors only: 5 made-up patients from the pool, then MedGemma (DP1-DP5). On the
            phone it scrolls with the cards (the list's header), so it never takes the list's room;
            with no patients yet it stays above the empty state (utils/demoPatientsPlace.ts). */}
        {stripPlace === 'aboveContent' ? <AddDemoPatients control={demoPatients} /> : null}

        {/* Sync Banner */}
        {(isSyncing || isConnecting) && (
          <View style={[styles.syncBanner, { backgroundColor: colors.secondary, borderBottomColor: colors.border }]}>
            <ActivityIndicator size="small" color={colors.text} />
            {isDownloading ? (
              <><CloudDownload size={14} color={colors.text} /><Text style={[styles.syncBannerText, { color: colors.text }]}>Downloading data...</Text></>
            ) : isUploading ? (
              <><CloudUpload size={14} color={colors.text} /><Text style={[styles.syncBannerText, { color: colors.text }]}>Uploading changes...</Text></>
            ) : (
              <Text style={[styles.syncBannerText, { color: colors.text }]}>Connecting...</Text>
            )}
          </View>
        )}

        {/* Content */}
        {error ? (
          <View style={styles.errorContainer}>
            <AlertCircle
              size={48}
              color={colors.error}
              style={styles.errorIcon}
            />
            <Text style={[styles.errorText, { color: colors.error }]}>{error}</Text>
            <TouchableOpacity
              style={[styles.retryButton, { backgroundColor: colors.primary }]}
              onPress={refreshPatients}
            >
              <View style={styles.retryButtonContent}>
                <RotateCcw size={16} color={colors.primaryForeground} />
                <Text style={[styles.retryButtonText, { color: colors.primaryForeground }]}>Retry</Text>
              </View>
            </TouchableOpacity>
          </View>
        ) : showsEmptyState ? (
          // Truly no patients synced — guide toward mission enrollment.
          // Filtered-to-zero keeps the tables' own "check your filters" empty states.
          <View style={styles.emptyMissionContainer}>
            <View style={[styles.emptyMissionIcon, { backgroundColor: colors.primary + '12' }]}>
              <Globe size={32} color={colors.primary} />
            </View>
            <Text style={[styles.emptyMissionTitle, { color: colors.text }]}>
              No patients in your dashboard
            </Text>
            <Text style={[styles.emptyMissionText, { color: colors.textSecondary }]}>
              {missionWords.emptyDashboardBody}
            </Text>
            <TouchableOpacity
              style={[styles.emptyMissionButton, { backgroundColor: colors.primary }]}
              onPress={() => (navigation as any).navigate('Profile')}
            >
              <Globe size={16} color={colors.primaryForeground} />
              <Text style={[styles.emptyMissionButtonText, { color: colors.primaryForeground }]}>
                {missionWords.emptyDashboardButtonPhone}
              </Text>
            </TouchableOpacity>
          </View>
        ) : isTablet ? (
          <TabletPatientTable
            data={filteredPatients}
            onCellPress={handleCellPress}
            activePatientId={activePatientId}
            isLoading={isLoading}
          />
        ) : (
          <MobilePatientDashboardTable
            data={filteredPatients}
            onRowClick={handlePatientPress}
            activePatientId={activePatientId}
            isLoading={isLoading}
            bottomInset={bottomInset}
            lookFirstIds={lookFirstIds}
            listHeader={
              stripPlace === 'listHeader' ? (
                <AddDemoPatients control={demoPatients} style={styles.stripInList} />
              ) : undefined
            }
            renderActions={patient => (
              <PatientMobileActions
                patient={patient}
                onStatusChange={changeStatus}
                onHospitalChange={updatePatientHospital}
                onPriorityChange={updatePatientPriority}
                onNotesChange={updatePatientNotes}
                onSpecialtyChange={canChangeSpecialty ? updatePatientSpecialties : undefined}
                onOpenPatient={handlePatientPress}
                onOpenChat={handleOpenChat}
                onTakeCase={(patientId, role) =>
                  takeCaseOffline(patientId, role)
                }
              />
            )}
          />
        )}

        {/* Tablet actions — no visible wrapper needed; BottomSheet modals are portaled */}
        {isTablet && showActions && selectedPatient && (
          <PatientMobileActions
            patient={selectedPatient}
            initialSheet={initialSheet}
            hideButtons
            onSheetClose={() => { setShowActions(false); setInitialSheet(null); }}
            onStatusChange={async (id, status) => {
              await changeStatus(id, status);
              setShowActions(false); setInitialSheet(null);
            }}
            onHospitalChange={async (id, hospital) => {
              await updatePatientHospital(id, hospital);
              setShowActions(false); setInitialSheet(null);
            }}
            onPriorityChange={async (id, priority) => {
              await updatePatientPriority(id, priority);
              setShowActions(false); setInitialSheet(null);
            }}
            onNotesChange={async (id, notes) => {
              await updatePatientNotes(id, notes);
              setShowActions(false); setInitialSheet(null);
            }}
            onSpecialtyChange={canChangeSpecialty ? async (id, specialties) => {
              await updatePatientSpecialties(id, specialties);
              setShowActions(false); setInitialSheet(null);
            } : undefined}
            onOpenPatient={(patient) => {
              setShowActions(false); setInitialSheet(null);
              handlePatientPress(patient);
            }}
            onOpenChat={(patient) => {
              setShowActions(false); setInitialSheet(null);
              handleOpenChat(patient);
            }}
            onTakeCase={async (patientId, role) => {
              await takeCaseOffline(patientId, role);
              setShowActions(false); setInitialSheet(null);
            }}
          />
        )}

        {/* Filter Sheet */}
        <FilterSheet
          visible={filterSheetVisible}
          onClose={() => setFilterSheetVisible(false)}
          filters={filters}
          onUpdateFilters={updateFilters}
          onClearFilters={clearFilters}
          activeFilterCount={activeFilterCount}
          accountType={user?.accountType}
          missions={missions}
          availableHospitals={availableHospitals}
          allPatients={patients}
          conflictCount={conflictCount}
        />

        {surgeryOn ? <ClearingPlanSheet target={clearing} onClose={() => setClearing(null)} /> : null}

        <DashboardHelpSheet
          visible={helpSheetVisible}
          onClose={() => setHelpSheetVisible(false)}
          accountType={user?.accountType}
          view={
            filters.showFollowUps
              ? 'follow-ups'
              : filters.showUnassignedSpecialty
                ? 'unassigned-specialty'
                : 'dashboard'
          }
        />

        {/* Chart access gate. Stays mounted and toggles `visible` — see the
            BottomSheet note in patient-chart/CLAUDE.md. */}
        <RequestChartAccessSheet
          visible={!!blockedAccess}
          onClose={() => setBlockedAccess(null)}
          patientId={blockedAccess?.patient.id || ''}
          message={blockedAccess?.message}
          onGranted={() => {
            // Read the patient before clearing — this closure captured
            // blockedAccess from the render that opened the sheet.
            const patient = blockedAccess?.patient;
            setBlockedAccess(null);
            if (patient) openChart(patient);
          }}
        />
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  // The list's own padding is around it already.
  stripInList: {
    marginHorizontal: 0,
    marginTop: 0,
    marginBottom: spacing.md,
  },
  container: {
    flex: 1,
  },
  header: {
    borderBottomWidth: 1,
    paddingBottom: spacing.md,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingTop: spacing.md,
    marginBottom: spacing.base,
  },
  titleBlock: {
    flexShrink: 1,
    marginRight: spacing.sm,
  },
  title: {
    fontSize: typography.fontSize.xxxl,
    fontWeight: typography.fontWeight.bold,
    marginBottom: spacing.xs,
  },
  subtitle: {
    fontSize: typography.fontSize.base,
  },
  subtitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.sm,
    rowGap: spacing.xs,
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  filterButton: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  filterBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  refreshButton: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statsContainer: {
    flexDirection: 'row',
    paddingHorizontal: spacing.base,
    gap: spacing.md,
    marginBottom: spacing.base,
  },
  statCard: {
    flex: 1,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
    borderWidth: 1,
    ...shadows.sm,
  },
  // Counters: page-title size with tabular figures, so the three cards' digits line up.
  statNumber: {
    ...typeStyles.pageTitle,
    ...tabularNums,
    marginBottom: spacing.xs,
  },
  statLabel: {
    fontSize: typography.fontSize.sm,
    textAlign: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.base,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    fontSize: typography.fontSize.base,
  },
  searchClear: {
    padding: spacing.sm,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.massive,
  },
  errorIcon: {
    marginBottom: spacing.base,
  },
  errorText: {
    fontSize: typography.fontSize.base,
    textAlign: 'center',
    marginBottom: spacing.base,
  },
  retryButton: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.lg,
  },
  retryButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  retryButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  emptyMissionContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.massive,
  },
  emptyMissionIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.base,
  },
  emptyMissionTitle: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  emptyMissionText: {
    fontSize: typography.fontSize.base,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: spacing.lg,
  },
  emptyMissionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: borderRadius.lg,
  },
  emptyMissionButtonText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
  syncBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  syncBannerText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
});

export default PatientDashboardScreenView;
