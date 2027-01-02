// apps/mobile/src/components/patient-chart/PatientChartView.tsx
// Main view component for patient chart with tabbed or dashboard interface

import React from 'react';
import { plural, t } from '@firstline/shared/i18n';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChartLookBanner } from './ChartLookBanner';
import {
  User,
  FileText,
  Pill,
  Image,
  MessageSquare,
  Video,
  ChevronLeft,
  AlertTriangle,
  Users,
} from 'lucide-react-native';
import { formatMrn } from '@firstline/shared/clinical';
import { useThemeColors } from '../../contexts/ThemeContext';
import { DemoHeaderMark } from '../demo/DemoHeaderMark';
import { usePatientChart } from './PatientChartContext';
import { NotesView } from './notes/NotesView';
import { TelegramMessagingContainer } from './messaging';
import { MediaGalleryView } from './media-gallery';
import { PatientInfoView } from './patient-info/PatientInfoView';
import { PatientChartDashboardView } from './PatientChartDashboardView';
import { CareTeamSheet } from './CareTeamSheet';
import { SendPatientSheet } from './SendPatientSheet';
import { PatientChartBottomBar } from './PatientChartBottomBar';
import { chartBottomBarHeight } from '../../utils/tabBarLayout';
import { AnesthesiaChartEntry } from './anesthesia/AnesthesiaChartEntry';
import { ANESTHESIA_RECORD_MODULE, useModule } from '../../hooks/useModule';
import { MedicationsView } from './medications';
import {
  VideoCallContainer,
  VideoCallSessionProvider,
  VideoCallSheet,
} from './video-call';
import { TranscriptionJobStatus } from './video-call/components/TranscriptionJobStatus';
import { Skeleton } from '../ui/Skeleton';
import { usePatientChartViewPreference } from '../../hooks/usePatientChartViewPreference';
// Fixed chrome above the scrolling content (header, banners, care-team strip, tab bar).
import { CHROME_MAX_FONT_SCALE } from '../../utils/textScale';
import { inReadingOrder, runsRightToLeft, scrollsUpright } from '../../i18n/neverMirrors';
import { Turned } from '../../i18n/Turned';
import { isTriage } from '@firstline/shared/user';
import { Button } from '../ui/Button';
import { useAuth } from '../../contexts/AuthContext';
import { ChartConflictResolve } from './ChartConflictResolve';
import { ConnectedChartHeader } from './chart-header/CollapsingChartHeader';
import {
  ChartAgeSexText,
  ChartAllergyBand,
  ChartCompactRow,
} from './chart-header/ChartHeaderParts';
import { ChartScrollProvider, useChartHeaderCollapse } from './chart-header/chartScroll';
import { useReduceMotion } from '../../hooks/useReduceMotion';
import { ageSexFacts, chartAllergies } from '../../utils/chartHeaderFacts';


/** Skeleton mirroring the SectionSummaryCard layout (icon circle + title line + preview line). */
const DashboardCardSkeleton: React.FC<{ colors: ReturnType<typeof useThemeColors> }> = ({ colors }) => (
  <View style={[skeletonStyles.dashboardCard, { borderColor: colors.border, backgroundColor: colors.surface }]}>
    <View style={skeletonStyles.dashboardCardHeader}>
      <Skeleton width={36} height={36} borderRadius={8} />
      <Skeleton width={100} height={16} borderRadius={4} style={{ marginLeft: 8 }} />
    </View>
    <View style={{ marginTop: 8, paddingLeft: 44 }}>
      <Skeleton width="80%" height={13} borderRadius={4} />
    </View>
  </View>
);

const PatientChartSkeleton: React.FC<{ mode: 'tabs' | 'dashboard' }> = ({ mode }) => {
  const colors = useThemeColors();
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      {/* Header skeleton — shared across both modes */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <View style={styles.headerButton}>
          <Skeleton width={24} height={24} borderRadius={4} />
        </View>
        <View style={styles.headerCenter}>
          <Skeleton width={160} height={18} borderRadius={4} />
          <Skeleton width={80} height={12} borderRadius={4} style={{ marginTop: 4 }} />
        </View>
        <View style={styles.headerButton} />
      </View>

      {mode === 'dashboard' ? (
        /* Dashboard mode: stacked summary cards */
        <View style={skeletonStyles.contentArea}>
          <DashboardCardSkeleton colors={colors} />
          <DashboardCardSkeleton colors={colors} />
          <DashboardCardSkeleton colors={colors} />
          <DashboardCardSkeleton colors={colors} />
          <DashboardCardSkeleton colors={colors} />
        </View>
      ) : (
        <>
          {/* Tabs mode: tab bar + content */}
          <View style={[styles.tabBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
            <View style={skeletonStyles.tabRow}>
              {[80, 72, 64, 80, 90, 72].map((w, i) => (
                <Skeleton key={i} width={w} height={32} borderRadius={6} style={{ marginHorizontal: 4 }} />
              ))}
            </View>
          </View>
          <View style={skeletonStyles.contentArea}>
            <View style={[skeletonStyles.card, { backgroundColor: colors.surface }]}>
              <Skeleton width="60%" height={16} borderRadius={4} />
              <Skeleton width="90%" height={14} borderRadius={4} style={{ marginTop: 12 }} />
              <Skeleton width="75%" height={14} borderRadius={4} style={{ marginTop: 8 }} />
              <Skeleton width="85%" height={14} borderRadius={4} style={{ marginTop: 8 }} />
            </View>
            <View style={[skeletonStyles.card, { backgroundColor: colors.surface }]}>
              <Skeleton width="40%" height={16} borderRadius={4} />
              <Skeleton width="100%" height={14} borderRadius={4} style={{ marginTop: 12 }} />
              <Skeleton width="70%" height={14} borderRadius={4} style={{ marginTop: 8 }} />
            </View>
            <View style={[skeletonStyles.card, { backgroundColor: colors.surface }]}>
              <Skeleton width="50%" height={16} borderRadius={4} />
              <Skeleton width="95%" height={14} borderRadius={4} style={{ marginTop: 12 }} />
              <Skeleton width="80%" height={14} borderRadius={4} style={{ marginTop: 8 }} />
              <Skeleton width="60%" height={14} borderRadius={4} style={{ marginTop: 8 }} />
            </View>
          </View>
        </>
      )}
    </SafeAreaView>
  );
};

interface PatientChartViewProps {
  onBack: () => void;
  onGoToChatAfterSend?: (threadId: string) => void;
  showHeaderActions?: boolean;
  /**
   * Anesthesia record prototype. Passed only by the chart screen; without both, or with the
   * device setting off, the chart shows nothing of the prototype.
   */
  onStartAnesthesiaCase?: () => void;
  onStartAnesthesiaShortCase?: () => void;
  onOpenAnesthesiaCases?: () => void;
  onOpenAnesthesiaAssessment?: () => void;
}

export const PatientChartView: React.FC<PatientChartViewProps> = ({
  onBack,
  onGoToChatAfterSend,
  showHeaderActions = true,
  onStartAnesthesiaCase,
  onStartAnesthesiaShortCase,
  onOpenAnesthesiaCases,
  onOpenAnesthesiaAssessment,
}) => {
  const colors = useThemeColors();
  const anesthesiaOn = useModule(ANESTHESIA_RECORD_MODULE);
  // The active tab follows the theme (the organization's colour, design-system Phase 9).
  const activeColor = colors.primaryText;
  const { chartView, setChartView } = usePatientChartViewPreference();
  const {
    patientInfo,
    loadingPatientInfo,
    patientError,
    activeTab,
    setActiveTab,
    fetchPatientData,
    careTeam,
    isCurrentUserLead,
    hasCareTeamConflict,
    careTeamConflicts,
    refreshMedia,
    listItems,
    loadingListItems,
    listItemsError,
  } = usePatientChart();
  const isAdmin = !!useAuth().user?.isAdmin;

  const insets = useSafeAreaInsets();
  const recordNumber = formatMrn(patientInfo?.mrn);
  // Reserve space for the absolute-positioned bottom bar so content isn't obscured
  const bottomBarHeight = showHeaderActions ? chartBottomBarHeight(insets.bottom) : 0;

  // The header shrinks to one row while the tab content is scrolled down (Phase 4b).
  const headerCollapse = useChartHeaderCollapse();
  const reduceMotion = useReduceMotion();
  const { reset: resetHeader } = headerCollapse;
  React.useEffect(() => {
    // A different list is on screen and starts at its top: open the header.
    resetHeader();
  }, [activeTab, chartView, resetHeader]);
  const ageSex = React.useMemo(
    () => ageSexFacts(patientInfo?.dob, patientInfo?.gender),
    [patientInfo?.dob, patientInfo?.gender],
  );
  const allergies = React.useMemo(
    () => chartAllergies(listItems, loadingListItems, listItemsError),
    [listItems, loadingListItems, listItemsError],
  );

  const [refreshing, setRefreshing] = React.useState(false);
  const [showCareTeamSheet, setShowCareTeamSheet] = React.useState(false);
  const [showSendSheet, setShowSendSheet] = React.useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchPatientData();
    setRefreshing(false);
  };

  const tabStripRef = React.useRef<ScrollView>(null);
  const tabStripOpened = React.useRef(false);
  const tabs = [
    { id: 'patient-info', label: t('Info'), icon: User },
    { id: 'notes', label: t('Notes'), icon: FileText },
    { id: 'medications', label: t('Meds'), icon: Pill },
    { id: 'images', label: t('Media'), icon: Image },
    { id: 'messaging', label: t('Messages'), icon: MessageSquare },
    { id: 'video', label: t('Video'), icon: Video },
  ];

  const renderTabContent = () => {
    switch (activeTab) {
      case 'patient-info':
        return <PatientInfoView />;

      case 'notes':
        return <NotesView />;

      case 'medications':
        return <MedicationsView />;

      case 'images':
        return <MediaGalleryView />;

      case 'messaging':
        return <TelegramMessagingContainer />;

      case 'video':
        return <VideoCallContainer />;

      default:
        return null;
    }
  };

  if (loadingPatientInfo && !patientInfo) {
    return <PatientChartSkeleton mode={chartView} />;
  }

  if (patientError) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
        <View style={styles.errorContainer}>
          <Text style={[styles.errorText, { color: colors.error }]}>{patientError}</Text>
          <Button onPress={handleRefresh}>Retry</Button>
        </View>
      </SafeAreaView>
    );
  }

  return (
    // Owns the LiveKit Room for the whole chart. Mounted here — above every
    // sheet — so minimizing the call, or opening another section, can't tear it
    // down. Call is chart-scoped: leaving unmounts this and ends the call.
    <VideoCallSessionProvider
      patientId={patientInfo?.id || ''}
      patientName={patientInfo?.patientName || 'Patient'}
      // Needed to write the call-transcript note: notes denormalize the
      // patient's email, and the provider stays free of chart imports.
      patientEmail={patientInfo?.email}
      patientLanguage={patientInfo?.language}
      // Pull the chart's media query forward rather than pushing an optimistic
      // entry: the context's local-photo list *replaces* the synced one when
      // non-empty, so appending here would hide every other chart photo. The
      // in-call filmstrip already gives the clinician immediate feedback, so
      // all this needs to do is stop the Media tab lagging by up to 30s.
      onPhotosChanged={() => void refreshMedia()}
    >
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
     <ChartScrollProvider value={headerCollapse.handlers}>
      {/* Header: open at the top of the content, one compact row while it is scrolled down
          (Phase 4b). Everything down to the care-team strip collapses; the tabs stay. */}
      <ConnectedChartHeader
        store={headerCollapse.store}
        reduceMotion={reduceMotion}
        onGainChange={headerCollapse.setGain}
        compact={
          <ChartCompactRow
            name={patientInfo?.patientName || 'Patient Chart'}
            ageSex={ageSex}
            allergies={allergies}
            onBack={onBack}
            onExpand={headerCollapse.expand}
            endSlot={<DemoHeaderMark />}
          />
        }
        expanded={
      <>
      <View style={[styles.headerOpen, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
       <View style={styles.headerRow}>
        <Button
          variant="ghost"
          size="icon"
          icon={<Turned><ChevronLeft size={24} color={colors.text} /></Turned>}
          onPress={onBack}
          accessibilityLabel={t('Back')}
        />
        <View style={styles.headerCenter}>
          <Text
            style={[styles.headerTitle, { color: colors.text }]}
            maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
            accessibilityRole="header"
          >
            {patientInfo?.patientName || 'Patient Chart'}
          </Text>
          <View style={styles.headerMeta}>
            {/* Record number, as on the web chart. A patient created offline has none until
                the server assigns it, so nothing shows then. */}
            {recordNumber ? (
              <Text
                style={[styles.headerSubtitle, { color: colors.textSecondary }]}
                maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                accessibilityLabel={`Record number ${recordNumber}`}
                testID="chart-record-number"
              >
                {`Record no. ${recordNumber}`}
              </Text>
            ) : null}
            <ChartAgeSexText ageSex={ageSex} separated={!!recordNumber} />
          </View>
        </View>
        {/* The right-hand slot balances the back button; on a demo with the banner closed it
            holds the demo mark. */}
        <View style={[styles.headerButton, styles.headerSlotEnd]}>
          <DemoHeaderMark />
        </View>
       </View>
        {/* Allergies stay in sight: every one here, a marker in the compact row. */}
        <ChartAllergyBand allergies={allergies} />
      </View>
      {/* A chart opened through a 24-hour look says so while the look lasts. */}
      {patientInfo?.id ? <ChartLookBanner patientId={patientInfo.id} /> : null}

      {/* Anesthesia record (Beta): renders nothing unless the organization switched it on
          (org-modules seam). */}
      {anesthesiaOn && patientInfo?.id && onStartAnesthesiaCase && onOpenAnesthesiaCases ? (
        <AnesthesiaChartEntry
          patientId={patientInfo.id}
          onStartCase={onStartAnesthesiaCase}
          onStartShortCase={onStartAnesthesiaShortCase}
          onOpenCases={onOpenAnesthesiaCases}
          onOpenAssessment={onOpenAnesthesiaAssessment}
        />
      ) : null}

      {/* Transcription progress for this patient. Uses the same banner slot as
          the care-team notice — above the tab bar, below the header — so it
          shows in both chart modes without touching either layout. */}
      {patientInfo?.id && (
        <View style={styles.transcriptionBanner}>
          <TranscriptionJobStatus patientId={patientInfo.id} />
        </View>
      )}

      {/* Care Team Conflict Banner */}
      {hasCareTeamConflict && (
        <View style={[styles.conflictBanner, { backgroundColor: colors.warning + '20', borderBottomColor: colors.warning }]}>
          <AlertTriangle size={18} color={colors.warningDark} />
          <View style={styles.conflictBannerText}>
            <Text
              style={[styles.conflictBannerTitle, { color: colors.warningDark }]}
              maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
            >
              Multiple clinicians claimed lead for this patient
            </Text>
            <Text
              style={[styles.conflictBannerSub, { color: colors.warningDark }]}
              maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
            >
              {isAdmin ? 'Choose who keeps the lead with Resolve.' : t('An admin will resolve this conflict.')}
              {isCurrentUserLead ? ' ' + t('You can yield lead below.') : ''}
            </Text>
          </View>
          {/* Admins settle it here as on the admin dashboard (admin parity M6a). */}
          {isAdmin ? <ChartConflictResolve conflicts={careTeamConflicts} /> : null}
        </View>
      )}

      {/* Care Team Summary */}
      {careTeam.length > 0 && (
        <View style={[styles.careTeamBar, { backgroundColor: colors.primary + '15', borderBottomColor: colors.primary + '30' }]}>
          {/* Icon and count wrap as one unit, so the icon never sits alone on a line. */}
          <View style={styles.careTeamCount}>
            <Users size={16} color={colors.primary} />
            <Text
              style={[styles.careTeamBarText, { color: colors.primary }]}
              maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
            >
              {plural(careTeam.length, { one: '# team member', other: '# team members' })}
            </Text>
          </View>
          {careTeam.filter(m => m.isLead).map(m => (
            <View key={m.id} style={[styles.careTeamLeadBadge, { backgroundColor: colors.primary }]}>
              <Text
                style={[styles.careTeamLeadText, { color: colors.primaryForeground }]}
                maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
              >
                {t('Lead: {name}', { name: m.userName || m.userEmail || t('Unknown') })}
              </Text>
            </View>
          ))}
        </View>
      )}
      </>
        }
      />

      {/* View Content: Dashboard or Tabs */}
      {chartView === 'dashboard' ? (
        <PatientChartDashboardView contentInsetBottom={bottomBarHeight} />
      ) : (
        <>
          {/* Tab Navigation */}
          <View style={[styles.tabBar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              // Right to left, a mirrored strip opened on its last tabs and went empty after a
              // redraw (i18n/neverMirrors.ts). So the scroll view itself stays left to right;
              // the tabs are drawn in reverse and the strip opens on its right end.
              ref={tabStripRef}
              style={scrollsUpright()?.outer}
              onContentSizeChange={
                runsRightToLeft()
                  ? () => {
                      // Once: a chosen tab changes the strip's width, and the strip must not
                      // jump back to its start under the finger.
                      if (tabStripOpened.current) return;
                      tabStripOpened.current = true;
                      tabStripRef.current?.scrollToEnd({ animated: false });
                    }
                  : undefined
              }
              contentContainerStyle={styles.tabBarContent}
            >
              {inReadingOrder(tabs).map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <TouchableOpacity
                    key={tab.id}
                    style={[
                      styles.tab,
                      scrollsUpright()?.inner,
                      isActive && {
                        borderBottomColor: activeColor,
                        borderBottomWidth: 3,
                      },
                    ]}
                    onPress={() => setActiveTab(tab.id)}
                  >
                    <Icon size={20} color={isActive ? activeColor : colors.textSecondary} />
                    <Text
                      maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
                      style={[
                        styles.tabLabel,
                        { color: colors.textSecondary },
                        isActive && { color: activeColor, fontWeight: '600' },
                      ]}
                    >
                      {tab.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Tab Content */}
          {activeTab === 'messaging' || activeTab === 'notes' || activeTab === 'images' || activeTab === 'patient-info' || activeTab === 'medications' ? (
            <View style={[styles.content, { paddingBottom: bottomBarHeight }]}>{renderTabContent()}</View>
          ) : (
            <ScrollView
              {...headerCollapse.handlers}
              style={styles.content}
              contentContainerStyle={[styles.contentContainer, { paddingBottom: bottomBarHeight }]}
            >
              {renderTabContent()}
            </ScrollView>
          )}
        </>
      )}

      <SendPatientSheet
        visible={showSendSheet}
        onClose={() => setShowSendSheet(false)}
        patient={patientInfo ? {
          id: patientInfo.id,
          patientName: patientInfo.patientName,
          firstName: patientInfo.firstName,
          lastName: patientInfo.lastName,
          status: patientInfo.status,
          priority: patientInfo.priority,
          hospital: patientInfo.hospital,
          chiefComplaint: patientInfo.chiefComplaint,
          // Scopes the "Doctors" recipient tab to this patient's mission.
          missionId: patientInfo.missionId,
        } : null}
        onGoToChatAfterSend={onGoToChatAfterSend}
        onFallbackBack={onBack}
      />

      <CareTeamSheet
        visible={showCareTeamSheet}
        onClose={() => setShowCareTeamSheet(false)}
        patientId={patientInfo?.id || ''}
      />

      {showHeaderActions && (
        <PatientChartBottomBar
          chartView={chartView}
          onToggleView={() => void setChartView(chartView === 'tabs' ? 'dashboard' : 'tabs')}
          onCareTeamPress={() => setShowCareTeamSheet(true)}
          careTeamCount={careTeam.length}
          hasCareTeamConflict={hasCareTeamConflict}
          onSendPress={() => setShowSendSheet(true)}
          onRefresh={handleRefresh}
          isRefreshing={refreshing}
          disabled={!patientInfo?.id}
          onBack={onBack}
        />
      )}

      {/* Live call, in its own sheet so opening another section can't unmount
          it. Minimizes to the header pill with a live thumbnail. */}
      <VideoCallSheet />
     </ChartScrollProvider>
    </SafeAreaView>
    </VideoCallSessionProvider>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  // The open chart header: the row (back, name, slot) and the allergy line under it.
  headerOpen: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  // Record number and age/sex on one line, wrapping at large text sizes.
  headerMeta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignItems: 'baseline',
    marginTop: 2,
  },
  // The same 44 pt square as the Back button (Button size="icon"), so the title stays centred.
  headerButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerSlotEnd: {
    width: undefined,
    minWidth: 44,
    alignItems: 'flex-end',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  // Name and record number wrap onto more lines at large text sizes instead of
  // overflowing the header; centred so a wrapped line sits under the first.
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
  },
  headerSubtitle: {
    fontSize: 12,
    textAlign: 'center',
  },
  tabBar: {
    borderBottomWidth: 1,
  },
  tabBarContent: {
    paddingHorizontal: 8,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 6,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabLabel: {
    fontSize: 14,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
  },
  tabContent: {
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  contentTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
    fontStyle: 'italic',
    paddingVertical: 40,
  },
  transcriptionBanner: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  conflictBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 10,
  },
  conflictBannerText: {
    flex: 1,
  },
  conflictBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  conflictBannerSub: {
    fontSize: 12,
    marginTop: 2,
  },
  // Wraps: at large text sizes the count and the lead badge(s) move onto their
  // own lines instead of running off the right edge.
  careTeamBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    columnGap: 8,
    rowGap: 4,
    borderBottomWidth: 1,
  },
  careTeamCount: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    gap: 6,
  },
  careTeamBarText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '500',
  },
  careTeamLeadBadge: {
    maxWidth: '100%',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  careTeamLeadText: {
    fontSize: 11,
    fontWeight: '600',
  },
});

const skeletonStyles = StyleSheet.create({
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  contentArea: {
    flex: 1,
    padding: 16,
    gap: 16,
  },
  card: {
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  dashboardCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  dashboardCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
});
