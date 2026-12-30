// apps/mobile/src/components/admin/AdminDashboardView.tsx
// Main Admin Dashboard View for mobile app
//
// Layout (admin parity M7, Kyle's Q2/Q9, D9): the sections under the web's category headings,
// in the web's order (utils/adminSections.ts); a "Jump to a section" row as the list's first
// row (it scrolls away, nothing new is fixed on screen) opening a sheet by category; the code
// list notices reminder card; search over titles, subtitles and categories. A pull to refresh
// (or the refresh button) loads the open section again, asks for Testing and the reminder
// again and reloads the setup checklist.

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
import type { AdminSectionCategory } from '@firstline/shared/admin';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../utils/theme';
import { AdminAccordionItem, AdminDashboardHeader } from './index';
import { SECTION_VIEWS } from './sectionComponents';
import {
  PHONE_ADMIN_SECTIONS,
  adminHelpLines,
  adminListRows,
  adminRowIndex,
  adminSectionGroups,
  phoneSectionShown,
  type AdminListRow,
} from '../../utils/adminSections';
import { checkAdminApiHealth } from '../../utils/admin/apiDebug';
import { DemoSectionNote } from './shared/DemoSectionNote';
import { demoAdminSectionNote, isAdminSectionBlockedInDemo } from '../../utils/demoAdminSections';
import { useIsDemo } from '../../hooks/useOrgProfile';
import { OpenCoolifyRow, SetupChecklistCard, SetupChecklistShowAgain } from './setupChecklist';
import { useSetupChecklistViewModel } from '../../viewModels/admin/useSetupChecklistViewModel';
import { useKeyboardOverlap, useRevealFocusedInput } from '../form/keyboard';
import { useSecureScreen } from '../../hooks/useSecureScreen';
import { adminSectionListsPatients } from '../../utils/patientNameScreens';
import { useTestAccountsOn } from '../../viewModels/admin/useTestingViewModel';
import { AdminCategoryHeading, AdminJumpRow, AdminJumpSheet } from './AdminSectionJump';
import { CodeListNoticesCard } from './codeListNotices/CodeListNoticesCard';
import { useCodeListNoticesReminder } from '../../viewModels/admin/useCodeListNoticesReminder';

// Section configurations: titles, subtitles and categories from the shared list
// (utils/adminSections), icons and views from sectionComponents.tsx.
interface SectionConfig {
  id: string;
  title: string;
  subtitle?: string;
  category: AdminSectionCategory;
  icon: LucideIcon;
  badge?: number;
  disabled?: boolean;
}

type Row = AdminListRow<SectionConfig>;

const ADMIN_SECTIONS: SectionConfig[] = PHONE_ADMIN_SECTIONS.map(section => ({
  id: section.id,
  title: section.title,
  subtitle: section.subtitle,
  category: section.category,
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
  const [showJumpSheet, setShowJumpSheet] = useState(false);
  // Sections that list patients by name hold the screen protection while open.
  useSecureScreen(adminSectionListsPatients(openSection));
  const [sectionLoadingStates, _setSectionLoadingStates] = useState<
    Record<string, boolean>
  >({});
  const checklist = useSetupChecklistViewModel();
  const listRef = useRef<FlatList<Row>>(null);
  // A field low in an open section (Verify Auth's 2FA code, a create form) scrolls into sight
  // above the keyboard: the list is measured against the field that has it (M7).
  const listFrameRef = useRef<View>(null);
  const listOffset = useRef(0);
  const scrollListTo = useCallback(
    (y: number) => listRef.current?.scrollToOffset({ offset: y, animated: true }),
    [],
  );
  useRevealFocusedInput({
    shown: keyboardShown,
    overlap: keyboardOverlapHeight,
    viewRef: listFrameRef,
    offset: listOffset,
    scrollTo: scrollListTo,
  });
  // Testing is listed only where the server has test accounts on (never on a demo); a pull to
  // refresh asks again. The same count reloads the open section (its view is drawn afresh, so
  // its view model loads again) and the reminder card.
  const [refreshCount, setRefreshCount] = useState(0);
  const testAccountsOn = useTestAccountsOn(isDemo, refreshCount);
  const reminder = useCodeListNoticesReminder(refreshCount);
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

  const searching = debouncedSearchTerm.trim().length > 0;

  // A new search shows its first match: the list starts at the top again (it may have been
  // scrolled far down an open section). Clearing the search leaves it where it is, so a
  // section opened from the jump sheet or a card keeps its scroll.
  React.useEffect(() => {
    if (debouncedSearchTerm.trim()) listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [debouncedSearchTerm]);

  // Category headings and the sections that match the search (title, subtitle or category).
  const rows = useMemo(
    () => adminListRows(shownSections, debouncedSearchTerm),
    [debouncedSearchTerm, shownSections],
  );
  const jumpGroups = useMemo(() => adminSectionGroups(shownSections), [shownSections]);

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

  // Open one section and scroll to it: from a checklist step, the reminder card, the jump
  // sheet and a notice's link. The search is cleared first, so the row is in the list.
  // While the header above the sections is still loading its height changes, which moves
  // the section away from the top: re-scroll on each header resize for a short while.
  const pendingScroll = useRef<{ index: number; until: number } | null>(null);
  const openSectionById = useCallback(
    (sectionId: string) => {
      setSearchTerm('');
      setDebouncedSearchTerm('');
      setOpenSection(sectionId);
      const index = adminRowIndex(adminListRows(shownSections, ''), sectionId);
      if (index >= 0) {
        pendingScroll.current = { index, until: Date.now() + 4000 };
        const scroll = () => listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0 });
        requestAnimationFrame(scroll);
        // Again once the section that was open (it may sit above this one) has folded away,
        // or the list stops short of the row or past it.
        setTimeout(scroll, 450);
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
      openSectionById(initialOpenSection);
    } else if (openRequest) {
      // A notice for the dashboard itself (no section): its top, nothing left open.
      pendingScroll.current = null;
      setOpenSection(null);
      requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: 0, animated: true }));
    }
  }, [initialOpenSection, initialEmail, openRequest, openSectionById]);

  const handleJumpPick = useCallback(
    (sectionId: string) => {
      setShowJumpSheet(false);
      openSectionById(sectionId);
    },
    [openSectionById],
  );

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
      if (!view) return null;
      // Keyed by the refresh count: a pull to refresh draws the open section afresh, so it
      // loads its data again (each section's view model loads when it is drawn).
      return (
        <React.Fragment key={`${section.id}:${refreshCount}`}>
          {view.render({ isDemo, openEmail: initialEmail, openSection: openSectionById })}
        </React.Fragment>
      );
    },
    [sectionLoadingStates, colors, isDemo, initialEmail, refreshCount, openSectionById],
  );

  // Render item for FlatList: a category heading or a section
  const renderRow = useCallback(
    ({ item }: { item: Row }) => {
      if (item.type === 'heading') {
        return <AdminCategoryHeading label={item.label} first={item.first} />;
      }
      const section = item.section;
      return (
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
      );
    },
    [
      openSection,
      sectionLoadingStates,
      debouncedSearchTerm,
      handleSectionToggle,
      renderSectionContent,
    ],
  );

  // Key extractor for FlatList
  const keyExtractor = useCallback((item: Row) => item.key, []);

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

  // Above the rows, all scrolling with the list (D9): the jump row first, then the reminder
  // card, then the server's links and the setup checklist. None while searching; the checklist
  // and server links describe the real server, so not on a demo either.
  const listHeader = searching ? null : (
    <View onLayout={onHeaderLayout}>
      <AdminJumpRow onPress={() => setShowJumpSheet(true)} />
      <CodeListNoticesCard vm={reminder} onOpenLegalDocuments={() => openSectionById('legalDocuments')} />
      {isDemo ? null : (
        <>
          <OpenCoolifyRow vm={checklist} />
          <SetupChecklistCard vm={checklist} onOpenSection={openSectionById} />
        </>
      )}
    </View>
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
              The sections are grouped under the same headings as on the web admin. Tap a
              section to open it. &quot;Jump to a section&quot;, at the top of the list, lists
              every section by heading.
            </Text>

            <Text style={[styles.helpSectionTitle, { color: colors.text }]}>
              Search
            </Text>
            <Text
              style={[styles.helpParagraph, { color: colors.textSecondary }]}
            >
              Use the search bar at the top to find a section. It looks at section names,
              their descriptions and their heading (for example, &quot;Organization&quot;).
            </Text>

            <Text style={[styles.helpSectionTitle, { color: colors.text }]}>
              Refresh
            </Text>
            <Text
              style={[styles.helpParagraph, { color: colors.textSecondary }]}
              testID="admin-help-refresh"
            >
              Pull down on the list, or tap the refresh button, to load the open section again
              from the server and this phone, and to check the setup checklist again. Anything
              typed in the open section and not saved yet is cleared.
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

      <View ref={listFrameRef} style={styles.listFrame} collapsable={false}>
        <FlatList
          ref={listRef}
          data={rows}
          onScroll={e => {
            listOffset.current = e.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          ListHeaderComponent={listHeader}
          ListFooterComponent={
            isDemo || searching ? null : <SetupChecklistShowAgain vm={checklist} />
          }
          onScrollToIndexFailed={info => {
            // Rows not measured yet: jump near it, then try again.
            listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true });
            setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, animated: true }), 250);
          }}
          renderItem={renderRow}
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
      </View>
      {/* The list ends above the keyboard, so a section's lower fields can scroll into sight. */}
      <View style={{ height: keyboardShown ? keyboardOverlapHeight : 0 }} />

      <AdminJumpSheet
        visible={showJumpSheet}
        groups={jumpGroups}
        openSection={openSection}
        onPick={handleJumpPick}
        onClose={() => setShowJumpSheet(false)}
      />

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
  listFrame: {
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
