// apps/mobile/src/components/admin/AdminDashboardView.tsx
// Main Admin Dashboard View for mobile app

import React, { useState, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView, // Add ScrollView back for help modal
  StyleSheet,
  RefreshControl,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { X, type LucideIcon } from 'lucide-react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../utils/theme';
import { AdminAccordionItem, AdminDashboardHeader } from './index';
import { SECTION_VIEWS } from './sectionComponents';
import { PHONE_ADMIN_SECTIONS, adminHelpLines, phoneSectionShown } from '../../utils/adminSections';
import { checkAdminApiHealth } from '../../utils/admin/apiDebug';
import { DemoSectionNote } from './shared/DemoSectionNote';
import { demoAdminSectionNote, isAdminSectionBlockedInDemo } from '../../utils/demoAdminSections';
import { useIsDemo } from '../../hooks/useOrgProfile';
import { OpenCoolifyRow, SetupChecklistCard, SetupChecklistShowAgain } from './setupChecklist';
import { useSetupChecklistViewModel } from '../../viewModels/admin/useSetupChecklistViewModel';
import { useKeyboardOverlap } from '../form/keyboard';
import { useSecureScreen } from '../../hooks/useSecureScreen';
import { adminSectionListsPatients } from '../../utils/patientNameScreens';
import { useTestAccountsOn } from '../../viewModels/admin/useTestingViewModel';

// Section configurations: titles and subtitles from the shared list (utils/adminSections),
// icons and views from sectionComponents.tsx.
interface SectionConfig {
  id: string;
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  badge?: number;
  disabled?: boolean;
}

const ADMIN_SECTIONS: SectionConfig[] = PHONE_ADMIN_SECTIONS.map(section => ({
  id: section.id,
  title: section.title,
  subtitle: section.subtitle,
  icon: SECTION_VIEWS[section.id].icon,
}));

interface AdminDashboardViewProps {
  initialOpenSection?: string | null;
  /** A person to open in the section (route param `email`, from a notification's link). */
  initialEmail?: string | null;
  /** A new value per tap on a notice (route param `at`): the same section opens again. */
  openRequest?: number | null;
}

export default function AdminDashboardView({
  initialOpenSection = null,
  initialEmail = null,
  openRequest = null,
}: AdminDashboardViewProps) {
  const colors = useThemeColors();
  // The keyboard's overlap with the dashboard: the list ends above it (UI-12).
  const keyboardFrameRef = useRef<View>(null);
  const {
    shown: keyboardShown,
    overlap: keyboardOverlapHeight,
    place: placeForKeyboard,
  } = useKeyboardOverlap(keyboardFrameRef);
  const isDemo = useIsDemo();
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [openSection, setOpenSection] = useState<string | null>(
    initialOpenSection,
  );
  const [showHelpModal, setShowHelpModal] = useState(false);
  // Sections that list patients by name hold the screen protection while open.
  useSecureScreen(adminSectionListsPatients(openSection));
  const [sectionLoadingStates, _setSectionLoadingStates] = useState<
    Record<string, boolean>
  >({});
  const checklist = useSetupChecklistViewModel();
  const listRef = useRef<FlatList<SectionConfig>>(null);
  // Testing is listed only where the server has test accounts on (never on a demo); a pull to
  // refresh asks again.
  const [refreshCount, setRefreshCount] = useState(0);
  const testAccountsOn = useTestAccountsOn(isDemo, refreshCount);
  const shownSections = useMemo(
    () => ADMIN_SECTIONS.filter(s => phoneSectionShown(s.id, { testAccountsOn })),
    [testAccountsOn],
  );

  // Debounced search with 300ms delay
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Filter sections based on debounced search term
  const filteredSections = useMemo(() => {
    if (!debouncedSearchTerm.trim()) {
      return shownSections;
    }

    const searchLower = debouncedSearchTerm.toLowerCase();
    return shownSections.filter(
      section =>
        section.title.toLowerCase().includes(searchLower) ||
        section.subtitle?.toLowerCase().includes(searchLower),
    );
  }, [debouncedSearchTerm, shownSections]); // Use debounced term

  // Memoized callbacks
  const handleSectionToggle = useCallback((sectionId: string) => {
    setOpenSection(prev => (prev === sectionId ? null : sectionId));
  }, []);

  const handleRefreshAll = useCallback(async () => {
    setIsRefreshing(true);
    setRefreshCount(n => n + 1);
    await Promise.all([
      checklist.refetch(),
      new Promise(resolve => setTimeout(resolve, 1000)),
    ]);
    setIsRefreshing(false);
  }, [checklist.refetch]);

  // A checklist step's button, or a notice's link: open that section and scroll to it.
  // While the checklist above the sections is still loading its height changes, which moves
  // the section away from the top: re-scroll on each header resize for a short while.
  const pendingScroll = useRef<{ index: number; until: number } | null>(null);
  const openSectionFromChecklist = useCallback(
    (sectionId: string) => {
      setSearchTerm('');
      setDebouncedSearchTerm('');
      setOpenSection(sectionId);
      const index = shownSections.findIndex(s => s.id === sectionId);
      if (index >= 0) {
        pendingScroll.current = { index, until: Date.now() + 4000 };
        requestAnimationFrame(() =>
          listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0 }),
        );
      }
    },
    [shownSections],
  );
  const onHeaderLayout = useCallback(() => {
    const pending = pendingScroll.current;
    if (!pending) return;
    if (Date.now() > pending.until) {
      pendingScroll.current = null;
      return;
    }
    requestAnimationFrame(() =>
      listRef.current?.scrollToIndex({ index: pending.index, animated: false, viewPosition: 0 }),
    );
  }, []);

  // A notice's link (notification taps D6), on arrival and again for each new tap (a second
  // notice while the dashboard is open, or the same one tapped again): open its section and
  // scroll it into view, as a checklist step does.
  const lastLink = useRef<string | null>(null);
  React.useEffect(() => {
    const link = `${initialOpenSection}|${initialEmail}|${openRequest ?? ''}`;
    if (link === lastLink.current) return;
    lastLink.current = link;
    if (initialOpenSection) {
      openSectionFromChecklist(initialOpenSection);
    } else if (openRequest) {
      // A notice for the dashboard itself (no section): its top, nothing left open.
      pendingScroll.current = null;
      setOpenSection(null);
      requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
    }
  }, [initialOpenSection, initialEmail, openRequest, openSectionFromChecklist]);

  const handleSearchChange = useCallback((text: string) => {
    setSearchTerm(text);
  }, []);

  const toggleHelpModal = useCallback(() => {
    setShowHelpModal(prev => !prev);
  }, []);

  // Check API health on mount
  React.useEffect(() => {
    const checkApi = async () => {
      const health = await checkAdminApiHealth();

      // An ended session is said once, by the sign-out itself (AuthContext).
      if (health.sessionEnded) return;
      if (!health.isAccessible || !health.hasAuth) {
        Alert.alert(
          'API Connection Issue',
          health.error || 'Unable to connect to admin API',
          [
            {
              text: 'OK',
              onPress: () => console.log('API health check failed:', health),
            },
          ],
        );
      } else {
        console.log('[AdminDashboard] API health check passed');
      }
    };

    checkApi();
  }, []);

  // Render section content
  const renderSectionContent = useCallback(
    (section: SectionConfig) => {
      const isLoading = sectionLoadingStates[section.id];

      if (isLoading) {
        return (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
              Loading {section.title}...
            </Text>
          </View>
        );
      }

      // Demo server: a section it doesn't allow opens with a note, not a form that fails.
      if (isDemo && isAdminSectionBlockedInDemo(section.id)) {
        return <DemoSectionNote description={demoAdminSectionNote(section.id)} />;
      }

      const view = SECTION_VIEWS[section.id as keyof typeof SECTION_VIEWS];
      return view ? view.render({ isDemo, openEmail: initialEmail }) : null;
    },
    [sectionLoadingStates, colors, isDemo, initialEmail],
  );

  // Render item for FlatList
  const renderSectionItem = useCallback(
    ({ item: section }: { item: SectionConfig }) => (
      <AdminAccordionItem
        key={section.id}
        id={section.id}
        title={section.title}
        subtitle={section.subtitle}
        icon={section.icon}
        badge={section.badge}
        disabled={section.disabled}
        loading={sectionLoadingStates[section.id]}
        searchTerm={debouncedSearchTerm}
        isOpen={openSection === section.id}
        onToggle={() => handleSectionToggle(section.id)}
      >
        {renderSectionContent(section)}
      </AdminAccordionItem>
    ),
    [
      openSection,
      sectionLoadingStates,
      debouncedSearchTerm,
      handleSectionToggle,
      renderSectionContent,
    ],
  );

  // Key extractor for FlatList
  const keyExtractor = useCallback((item: SectionConfig) => item.id, []);

  // List empty component
  const ListEmptyComponent = useCallback(
    () => (
      <View style={styles.emptyState}>
        <Text style={[styles.emptyStateText, { color: colors.textSecondary }]}>
          No sections match your search.
        </Text>
        <Text
          style={[styles.emptyStateSubtext, { color: colors.textSecondary }]}
        >
          Try searching for something else.
        </Text>
      </View>
    ),
    [colors],
  );

  // Render help modal
  const renderHelpModal = () => (
    <Modal
      visible={showHelpModal}
      transparent
      animationType="fade"
      onRequestClose={toggleHelpModal}
    >
      <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
        <View
          style={[styles.modalContent, { backgroundColor: colors.surface }]}
        >
          {/* Header */}
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Admin Dashboard Help
            </Text>
            <TouchableOpacity
              onPress={toggleHelpModal}
              style={styles.closeButton}
            >
              <X size={24} color={colors.text} />
            </TouchableOpacity>
          </View>

          {/* Content */}
          <ScrollView style={styles.modalBody}>
            <Text style={[styles.helpText, { color: colors.text }]}>
              Welcome to the Admin Dashboard!
            </Text>

            <Text style={[styles.helpSectionTitle, { color: colors.text }]}>
              Getting Started
            </Text>
            <Text
              style={[styles.helpParagraph, { color: colors.textSecondary }]}
            >
              This dashboard allows you to manage various aspects of
              Firstline. Tap on any section below to expand it and
              access its features.
            </Text>

            <Text style={[styles.helpSectionTitle, { color: colors.text }]}>
              Search
            </Text>
            <Text
              style={[styles.helpParagraph, { color: colors.textSecondary }]}
            >
              Use the search bar at the top to quickly find specific sections.
              The search filters both section titles and descriptions.
            </Text>

            <Text style={[styles.helpSectionTitle, { color: colors.text }]}>
              Refresh
            </Text>
            <Text
              style={[styles.helpParagraph, { color: colors.textSecondary }]}
            >
              Tap the refresh button to reload data across all sections. You can
              also pull down on the screen to refresh.
            </Text>

            <Text style={[styles.helpSectionTitle, { color: colors.text }]}>
              Sections
            </Text>
            <Text
              style={[styles.helpParagraph, { color: colors.textSecondary }]}
            >
              {adminHelpLines(
                PHONE_ADMIN_SECTIONS.filter(s => phoneSectionShown(s.id, { testAccountsOn })),
              ).join('\n')}
            </Text>

            <Text style={[styles.helpSectionTitle, { color: colors.text }]}>
              Need More Help?
            </Text>
            <Text
              style={[styles.helpParagraph, { color: colors.textSecondary }]}
            >
              Contact the development team for additional support or to report
              issues.
            </Text>
          </ScrollView>

          {/* Footer */}
          <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
            <TouchableOpacity
              style={[styles.modalButton, { backgroundColor: colors.primary }]}
              onPress={toggleHelpModal}
            >
              <Text style={[styles.modalButtonText, { color: colors.primaryForeground }]}>Got it!</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

  return (
    <View
      ref={keyboardFrameRef}
      style={[styles.container, { backgroundColor: colors.background }]}
      onLayout={placeForKeyboard}
      collapsable={false}
    >
      {/* Header */}
      <AdminDashboardHeader
        searchTerm={searchTerm}
        onSearchChange={handleSearchChange}
        onRefresh={handleRefreshAll}
        onHelp={toggleHelpModal}
        isRefreshing={isRefreshing}
      />

      <FlatList
        ref={listRef}
        data={filteredSections}
        // The setup checklist and server links describe the real server: not on a demo.
        ListHeaderComponent={
          isDemo || debouncedSearchTerm.trim() ? null : (
            <View onLayout={onHeaderLayout}>
              <OpenCoolifyRow vm={checklist} />
              <SetupChecklistCard vm={checklist} onOpenSection={openSectionFromChecklist} />
            </View>
          )
        }
        ListFooterComponent={
          isDemo || debouncedSearchTerm.trim() ? null : <SetupChecklistShowAgain vm={checklist} />
        }
        onScrollToIndexFailed={info => {
          // Rows not measured yet: jump near it, then try again.
          listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
          setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, animated: true }), 250);
        }}
        renderItem={renderSectionItem}
        keyExtractor={keyExtractor}
        contentContainerStyle={styles.scrollContent}
        // With the keyboard up the first tap on Create / Reset / Save acts instead of only
        // closing the keyboard, and a drag closes it (UI-12).
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefreshAll}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={ListEmptyComponent}
        removeClippedSubviews={true}
        maxToRenderPerBatch={5}
        updateCellsBatchingPeriod={50}
        windowSize={10}
      />
      {/* The list ends above the keyboard, so a section's lower fields can scroll into sight. */}
      <View style={{ height: keyboardShown ? keyboardOverlapHeight : 0 }} />

      {/* Help Modal */}
      {renderHelpModal()}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.base,
    // Room for the collapsed Data Preferences sheet and the tab bar, which
    // sit over the end of the list (about 140 pt).
    paddingBottom: 160,
  },
  loadingContainer: {
    padding: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: typography.fontSize.base,
  },
  emptyState: {
    padding: spacing.xxxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateText: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
    textAlign: 'center',
    marginBottom: spacing.sm,
  },
  emptyStateSubtext: {
    fontSize: typography.fontSize.base,
    textAlign: 'center',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    // backgroundColor set inline via colors.overlay
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.base,
  },
  modalContent: {
    width: '100%',
    maxWidth: 600,
    maxHeight: '80%',
    borderRadius: borderRadius.xl,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.base,
    borderBottomWidth: 1,
    // borderBottomColor set inline via colors.border
  },
  modalTitle: {
    fontSize: typography.fontSize.xl,
    fontWeight: typography.fontWeight.bold,
  },
  closeButton: {
    padding: spacing.xs,
  },
  modalBody: {
    padding: spacing.base,
  },
  helpText: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.semibold,
    marginBottom: spacing.md,
  },
  helpSectionTitle: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.bold,
    marginTop: spacing.base,
    marginBottom: spacing.sm,
  },
  helpParagraph: {
    fontSize: typography.fontSize.base,
    lineHeight: typography.fontSize.base * 1.5,
    marginBottom: spacing.md,
  },
  modalFooter: {
    padding: spacing.base,
    borderTopWidth: 1,
    // borderTopColor set inline via colors.border
  },
  modalButton: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    alignItems: 'center',
  },
  modalButtonText: {
    // color set inline via colors.textInverse
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
  },
});
