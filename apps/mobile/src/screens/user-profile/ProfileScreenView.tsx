import React, { useState } from 'react';
import { NavigationContext, NavigationRouteContext } from '@react-navigation/native';
import {
  ScrollView,
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Image,
  Platform,
} from 'react-native';
import {
  Settings,
  Plus,
  Pencil,
  Key,
  ShieldCheck,
  FileText,
  Camera,
  Globe,
  Mic,
  Download,
  MessageSquare,
  RefreshCw,
  CloudCheck,
  KeyRound,
  Cpu,
} from 'lucide-react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  Easing,
  cancelAnimation,
} from 'react-native-reanimated';
import { useTheme } from '../../contexts/ThemeContext';
import { useProfileViewModel } from './useProfileViewModel';
import { useAuth } from '../../contexts/AuthContext';
import { useDownloadProgress } from '../../contexts/DownloadProgressContext';
import type { Theme } from '../../utils/theme';
import { spacing, typography } from '../../utils/theme';
import { SettingsSheet } from '../settings/SettingsSheet';
import { DownloadProgressBadge } from '../../components/ui/DownloadProgressBadge';
import { RoleIcon } from '../../components/ui/RoleIcon';

// Import new profile components
import {
  PasskeyManagementSheet,
  TotpManagementSheet,
  MedicalLicenseSheet,
  MedicalLicenseUploadSheet,
  PhotoUploadSheet,
  LanguagePickerSheet,
  CountryPickerSheet,
  SpecialtyPickerSheet,
  ModelDownloadsSheet,
  AudioRecorderTestSheet,
  FeedbackSheet,
  MyFeedbackSheet,
  MissionInfoSheet,
  MissionEnrollmentSheet,
  SyncStatusSheet,
  ChangePasswordSheet,
  AppVersionFooter,
} from './components';
import { useMissions, useMyMissions, type MissionOption } from '../../hooks/useMissions';
import { useMissionMembers } from '../../hooks/useMissionMembers';
import { formatDiagnosticsDescription } from '../../utils/gatherSyncDiagnostics';
import type { FeedbackPrefill } from './components/FeedbackSheet';
import { useSyncStatus } from '../../hooks/powersync';
import { FeatureFlags } from '../../config/featureFlags';
import { formatDob } from '@firstline/shared/patient-utils';
import { useIsDemo } from '../../hooks/useOrgProfile';
import { useMissionPhrases } from '../../hooks/useMissionPhrases';
import { DemoAccountBox } from '../../components/demo/DemoAccountBox';
import { DemoHeaderMark } from '../../components/demo/DemoHeaderMark';
import { DemoLeaveButton } from '../../components/demo/DemoLeaveButton';
import { FormFooter, FormLayout } from '../../components/form/FormLayout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { androidStatusBarInset } from '../../utils/statusBarInset';
import { useBottomChromeInset } from '../../hooks/useBottomChrome';
import { demoUploadNotice } from '../../services/demoUploads';
import { Button } from '../../components/ui/Button';
import { ProfileChangeRequestSheet } from './components/ProfileChangeRequestSheet';
import {
  pendingLine,
  removeSpecialtyPrompt,
  specialtyRemoval,
  withdrawPrompt,
} from '../../utils/profileChangeRequests';
import { ProfileLogSection } from './components/ProfileLogSection';
import { useMedGemmaOnDeviceRow } from './hooks/useMedGemmaOnDevice';
import { ON_DEVICE_WORDS } from '../../utils/medgemma/onDevice';
import { isClinician, STORED_ACCOUNT_TYPES, type AdminGatedProfileField } from '@firstline/shared/user';
import { sameAccountKind } from '../../utils/accountKind';
import { askSignOut } from '../../services/LocalDataGuard';
import { useSignOutSheet } from '../../components/SignOutSheet';
import { accountTypeWord } from '@firstline/shared/patient';
import { errorForLog } from '../../utils/logSafe';
import { Heading } from '../../components/ui/Heading';

/** Room the title leaves for the screen padding, Edit and the three header buttons. */
const TITLE_INSET = 230;

export default function ProfileScreenView() {
  const { theme } = useTheme();
  const { user, logout } = useAuth();
  const isDemo = useIsDemo();
  const { downloads, isAnyDownloading, totalProgress, downloadCount } = useDownloadProgress();
  const styles = createStyles(theme);
  const insets = useSafeAreaInsets();
  // Android draws edge to edge and SafeAreaView is a plain View there: without this the
  // title sits under the status bar. 0 on iPhone.
  const statusBarInset = androidStatusBarInset(Platform.OS, insets.top);
  const bottomChrome = useBottomChromeInset({ insideSafeAreaView: true });
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  // Sign-out question with this phone's storage picture (components/SignOutSheet.tsx).
  const signOutSheet = useSignOutSheet();

  // Sheet visibility states
  const [isPasskeySheetOpen, setIsPasskeySheetOpen] = useState(false);
  const [isTotpSheetOpen, setIsTotpSheetOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [isMedicalLicenseSheetOpen, setIsMedicalLicenseSheetOpen] = useState(false);
  const [isMedicalLicenseUploadSheetOpen, setIsMedicalLicenseUploadSheetOpen] = useState(false);
  const [isPhotoUploadSheetOpen, setIsPhotoUploadSheetOpen] = useState(false);
  const [isLanguagePickerOpen, setIsLanguagePickerOpen] = useState(false);
  const [isCountryPickerOpen, setIsCountryPickerOpen] = useState(false);
  const [isSpecialtyPickerOpen, setIsSpecialtyPickerOpen] = useState(false);
  const [isModelDownloadsSheetOpen, setIsModelDownloadsSheetOpen] = useState(false);
  // MedGemma on this phone: test builds on 8 GB+ phones only (docs/features/medgemma/on-device-d1.md).
  const showMedGemmaOnDevice = useMedGemmaOnDeviceRow();
  const [isMedGemmaOnDeviceOpen, setIsMedGemmaOnDeviceOpen] = useState(false);
  const [isAudioRecorderTestSheetOpen, setIsAudioRecorderTestSheetOpen] = useState(false);
  const [isFeedbackSheetOpen, setIsFeedbackSheetOpen] = useState(false);
  const [isMyFeedbackSheetOpen, setIsMyFeedbackSheetOpen] = useState(false);
  const [selectedMission, setSelectedMission] = useState<MissionOption | null>(null);
  const [isMissionEnrollmentOpen, setIsMissionEnrollmentOpen] = useState(false);
  const [isSyncSheetOpen, setIsSyncSheetOpen] = useState(false);
  const [is2faExpanded, setIs2faExpanded] = useState(false);
  const [feedbackPrefill, setFeedbackPrefill] = useState<FeedbackPrefill | undefined>();
  // Account type / specialties change request sheet (non-admins), by field; null = closed.
  const [requestField, setRequestField] = useState<AdminGatedProfileField | null>(null);

  const {
    profile,
    formData,
    isLoading,
    isEditing,
    isSaving,
    error,
    setIsEditing,
    updateFormData,
    handleSave,
    handleCancel,
    refreshProfile,
    removeSpecialty,
    removeLanguage,
    removeCountry,
    isAdmin,
    pendingRequests,
    submitChangeRequest,
    withdrawRequest,
    removeOwnSpecialty,
    logRefreshKey,
  } = useProfileViewModel(user?.id || '');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Missions in the organisation's word (a telehealth demo visitor reads Program).
  const missionWords = useMissionPhrases();
  // Missions data from PowerSync (offline): the account's current team_members rows (PRG9).
  const { missionsOf, loading: membershipLoading } = useMissionMembers(!!user?.id);
  const userMissionIds: string[] | null = membershipLoading ? null : missionsOf(user?.id);
  const { missions: myMissions, loading: myMissionsLoading } = useMyMissions(userMissionIds);
  const { missions: allMissions, loading: allMissionsLoading } = useMissions();
  const { isDownloading: isSyncDownloading, isConnecting: isSyncConnecting } = useSyncStatus({
    pollInterval: 2500,
    enableDetailedLogging: false,
  });

  // Spinning animation for sync icon
  const isSyncActive = isSyncDownloading || isSyncConnecting;
  const syncRotation = useSharedValue(0);
  React.useEffect(() => {
    if (isSyncActive) {
      syncRotation.value = withRepeat(
        withTiming(360, { duration: 1500, easing: Easing.linear }),
        -1,
        false,
      );
    } else {
      cancelAnimation(syncRotation);
      syncRotation.value = withTiming(0, { duration: 300 });
    }
  }, [isSyncActive]);
  const syncIconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${syncRotation.value}deg` }],
  }));

  // A notice's button asks Profile to open the authenticator setup (two-factor again) or to show
  // the missions (a mission notice): params `open` and `at` (utils/notifications/openTarget.ts).
  // Read from the context, not useRoute: tests render this screen outside a navigator.
  const profileRoute = React.useContext(NavigationRouteContext) as
    | { params?: { open?: string; at?: number } }
    | undefined;
  const profileNavigation = React.useContext(NavigationContext);
  const openRequest = profileRoute?.params?.open;
  const openRequestAt = profileRoute?.params?.at;
  const profileScrollRef = React.useRef<ScrollView>(null);
  const missionsSectionY = React.useRef<number | null>(null);
  const missionsScrollTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const missionsScrollUntil = React.useRef(0);
  const scrollToMissions = React.useCallback(() => {
    const y = missionsSectionY.current;
    if (y !== null) profileScrollRef.current?.scrollTo({ y: Math.max(0, y - spacing.md), animated: true });
  }, []);
  React.useEffect(() => () => {
    if (missionsScrollTimer.current) clearTimeout(missionsScrollTimer.current);
  }, []);
  React.useEffect(() => {
    if (!openRequest) return;
    // Once: a remount (the light/dark switch remounts the tabs) must not open it again.
    profileNavigation?.setParams({ open: undefined, at: undefined } as never);
    if (openRequest === 'twoFactor' && !isDemo) {
      setIs2faExpanded(true);
      setIsTotpSheetOpen(true);
    } else if (openRequest === 'missions') {
      // After the tab has drawn, so the section has a place. On a first visit the sections
      // above still load and move it: its onLayout scrolls again for a few seconds.
      missionsScrollUntil.current = Date.now() + 4000;
      if (missionsScrollTimer.current) clearTimeout(missionsScrollTimer.current);
      missionsScrollTimer.current = setTimeout(scrollToMissions, 350);
    }
  }, [openRequest, openRequestAt, isDemo, profileNavigation]);

  const shouldUseMissionFallback = !userMissionIds &&
    (membershipLoading || isSyncDownloading || isSyncConnecting);
  const missionsToRender: MissionOption[] = userMissionIds
    ? myMissions
    : shouldUseMissionFallback
      ? allMissions
      : [];
  const missionSectionLoading = membershipLoading || myMissionsLoading || allMissionsLoading;
  // Always show the section — zero-mission users need the edit affordance to enroll
  const shouldShowMissionsSection = true;

  // Define handleLogout BEFORE the conditional returns so it's always available
  const handleLogout = async () => {
    // Sign out, keeping or removing this phone's patient data (LocalDataGuard asks, and
    // settles unsent changes first when the data goes).
    const answer = await askSignOut(signOutSheet.choose);
    if (!answer) return;
    try {
      console.log('🚪 Logging out...', answer.removeLocalData ? '(removing local data)' : '');
      // The one sign-out: App.tsx follows it (sessionEvents.onSignedOut).
      await logout(answer);
    } catch (err) {
      console.error('❌ Logout error:', errorForLog(err));
      Alert.alert('Error', 'Failed to logout. Please try again.');
    }
  };

  // Handle language selection
  const handleLanguageSelectionChange = (languages: string[]) => {
    updateFormData('languages', languages);
  };

  // Handle country selection
  const handleCountrySelectionChange = (countries: string[]) => {
    updateFormData('countries', countries);
  };

  // Handle specialty selection
  const handleSpecialtySelectionChange = (specialties: string[]) => {
    updateFormData('doctorSpecialty', specialties);
  };

  // Handle photo update
  const handlePhotoUpdated = (imageUrl?: string) => {
    if (formData) {
      updateFormData('image', imageUrl);
    }
    refreshProfile();
  };

  // Loading state
  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { paddingTop: statusBarInset }]}>
        <View style={styles.container}>
          <View style={styles.header}>
            <Heading horizontalInset={TITLE_INSET}>Profile</Heading>
            <TouchableOpacity
              onPress={() => setIsSettingsOpen(true)}
              style={styles.settingsButton}
              hitSlop={HEADER_ICON_SLOP}
              accessibilityRole="button"
              accessibilityLabel="Settings"
            >
              <Settings size={24} color={theme.colors.text} strokeWidth={2} />
            </TouchableOpacity>
          </View>
          {/* Logout Button in Loading State */}
          <View style={styles.logoutContainer}>
            <Button variant="destructive" size="lg" onPress={handleLogout}>
              Logout
            </Button>
          </View>
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Loading profile...</Text>
          </View>
        </View>
        {signOutSheet.sheet}
        {/* The gear works while the profile loads too: Settings needs nothing from it. */}
        <SettingsSheet visible={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
      </SafeAreaView>
    );
  }

  // Error state (nothing loaded). A failed save keeps the form and shows an alert instead.
  if (error && !profile) {
    return (
      <SafeAreaView style={[styles.safeArea, { paddingTop: statusBarInset }]}>
        <View style={styles.container}>
          <View style={styles.header}>
            <Heading horizontalInset={TITLE_INSET}>Profile</Heading>
            <TouchableOpacity
              onPress={() => setIsSettingsOpen(true)}
              style={styles.settingsButton}
              hitSlop={HEADER_ICON_SLOP}
              accessibilityRole="button"
              accessibilityLabel="Settings"
            >
              <Settings size={24} color={theme.colors.text} strokeWidth={2} />
            </TouchableOpacity>
          </View>
          {/* Logout Button in Error State */}
          <View style={styles.logoutContainer}>
            <Button variant="destructive" size="lg" onPress={handleLogout}>
              Logout
            </Button>
          </View>
          <View style={styles.errorContainer}>
            <Text style={styles.errorIcon}>⚠️</Text>
            <Text style={styles.errorText}>{error}</Text>
            <Button variant="outline" onPress={refreshProfile} style={{ marginTop: spacing.md }}>
              Retry
            </Button>
          </View>
        </View>
        {signOutSheet.sheet}
        {/* The gear works when the profile could not be loaded (no connection at launch):
            Settings needs nothing from it, and it holds "Start here" and the server choice. */}
        <SettingsSheet visible={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
      </SafeAreaView>
    );
  }

  // Check for profile/formData after defining handleLogout
  if (!profile || !formData) {
    return null;
  }

  // Move these inside the main render after the checks
  const handleSavePress = async () => {
    await handleSave();
  };

  const handleEditPress = () => {
    setIsEditing(true);
  };

  const handleCancelPress = () => {
    handleCancel();
  };

  const renderReadOnlyField = (label: string, value: string) => (
    <View style={styles.fieldContainer}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  );

  const renderEditableField = (
    label: string,
    field: keyof typeof formData,
    placeholder: string,
  ) => (
    <View style={styles.fieldContainer}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={formData[field] as string}
        onChangeText={value => updateFormData(field, value)}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.placeholder}
      />
    </View>
  );

  const renderGenderPicker = () => (
    <View style={styles.fieldContainer}>
      <Text style={styles.fieldLabel}>Gender</Text>
      {isEditing ? (
        <View style={styles.pickerContainer}>
          <TouchableOpacity
            style={[
              styles.pickerOption,
              formData.gender === 'Male' && styles.pickerOptionSelected,
            ]}
            onPress={() => updateFormData('gender', 'Male')}
          >
            <Text
              style={[
                styles.pickerOptionText,
                formData.gender === 'Male' && styles.pickerOptionTextSelected,
              ]}
            >
              Male
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.pickerOption,
              formData.gender === 'Female' && styles.pickerOptionSelected,
            ]}
            onPress={() => updateFormData('gender', 'Female')}
          >
            <Text
              style={[
                styles.pickerOptionText,
                formData.gender === 'Female' && styles.pickerOptionTextSelected,
              ]}
            >
              Female
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={styles.fieldValue}>
          {formData.gender || 'Not specified'}
        </Text>
      )}
    </View>
  );

  // Non-admins: account type and specialties are read-only, with "Request a change" and the
  // open request's value (edge audit Phase 6). Admins edit them in the form.
  const confirmWithdraw = (field: AdminGatedProfileField) => {
    const prompt = withdrawPrompt(pendingRequests[field]);
    Alert.alert(prompt.title, prompt.message, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Withdraw',
        style: 'destructive',
        onPress: async () => {
          setBusyAction(`withdraw-${field}`);
          const result = await withdrawRequest(field);
          setBusyAction(null);
          if (!result.ok) Alert.alert('Could not withdraw', result.message);
        },
      },
    ]);
  };

  // Removing one of your own specialties needs no admin (adding one back does).
  const confirmRemoveSpecialty = (specialty: string) => {
    const prompt = removeSpecialtyPrompt(specialty);
    Alert.alert(prompt.title, prompt.message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setBusyAction(`remove-${specialty}`);
          const result = await removeOwnSpecialty(specialty);
          setBusyAction(null);
          if (!result.ok) Alert.alert('Could not remove', result.message);
        },
      },
    ]);
  };

  const renderRequestRow = (field: AdminGatedProfileField) => {
    const waiting = pendingLine(pendingRequests[field]);
    return (
      <View style={styles.requestRow}>
        {waiting ? (
          <Text style={styles.requestPending} testID={`profile-pending-${field}`}>
            {waiting}
          </Text>
        ) : null}
        <View style={styles.requestButtons}>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setRequestField(field)}
            style={styles.requestButton}
            testID={`profile-request-${field}`}
          >
            Request a change
          </Button>
          {waiting ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={() => confirmWithdraw(field)}
              disabled={busyAction !== null}
              style={styles.requestButton}
              testID={`profile-withdraw-${field}`}
            >
              {busyAction === `withdraw-${field}` ? 'Withdrawing…' : 'Withdraw request'}
            </Button>
          ) : null}
        </View>
      </View>
    );
  };

  const renderAccountTypePicker = () => (
    <View style={styles.fieldContainer}>
      <Text style={styles.fieldLabel}>Account Type</Text>
      {isEditing && isAdmin ? (
        <View style={styles.pickerContainer}>
          {STORED_ACCOUNT_TYPES.map(type => {
            const isSelected = sameAccountKind(formData.accountType, type);

            return (
              <TouchableOpacity
                key={type}
                style={[
                  styles.pickerOption,
                  isSelected && styles.pickerOptionSelected,
                ]}
                onPress={() => updateFormData('accountType', type)}
              >
                <RoleIcon
                  accountType={type}
                  size={16}
                  {...(isSelected ? { color: theme.colors.textInverse } : {})}
                />
                <Text
                  style={[
                    styles.pickerOptionText,
                    isSelected && styles.pickerOptionTextSelected,
                  ]}
                >
                  {accountTypeWord(type)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      ) : (
        <View style={styles.fieldValueRow}>
          <RoleIcon accountType={formData.accountType} size={16} />
          <Text style={styles.fieldValue}>{accountTypeWord(formData.accountType)}</Text>
        </View>
      )}
      {!isAdmin && renderRequestRow('accountType')}
    </View>
  );

  const renderChipListWithAdd = (
    label: string,
    items: string[],
    onRemove?: (item: string) => void,
    onAdd?: () => void,
    footer?: React.ReactNode,
    /** Show the remove mark outside edit mode too (a person's own specialties). */
    removeAlways = false,
    /** A Doctor's last specialty: no remove mark, this short hint under the list instead. */
    keepHint: string | null = null,
  ) => (
    <View style={styles.fieldContainer}>
      <View style={styles.fieldLabelRow}>
        <Text style={styles.fieldLabel}>{label}</Text>
        {isEditing && onAdd && (
          <TouchableOpacity
            style={styles.addChipButton}
            onPress={onAdd}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Plus size={18} color={theme.colors.primary} />
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.chipContainer}>
        {items.map((item, index) => (
          <View key={index} style={styles.chip}>
            <Text style={styles.chipText}>{item}</Text>
            {(isEditing || removeAlways) && onRemove && !keepHint && (
              <TouchableOpacity
                onPress={() => onRemove(item)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                disabled={busyAction !== null}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item}`}
                testID={`chip-remove-${item}`}
              >
                <Text style={styles.chipRemove}>×</Text>
              </TouchableOpacity>
            )}
          </View>
        ))}
        {items.length === 0 && (
          <Text style={styles.emptyChipText}>None selected</Text>
        )}
      </View>
      {keepHint && (isEditing || removeAlways) && onRemove && (
        <Text style={styles.lastSpecialtyHint} testID="last-specialty-hint">{keepHint}</Text>
      )}
      {footer}
    </View>
  );

  const formatDate = (date: string | Date | undefined) =>
    // Calendar date as stored: new Date(...) in local time is a day early west of UTC.
    formatDob(date) || 'Not specified';

  const isDoctor = isClinician(formData.accountType);
  const hasProfileImage = !!formData.image;

  return (
    <SafeAreaView style={[styles.safeArea, { paddingTop: statusBarInset }]}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          {/* The demo mark beside the title, only on a demo while its banner is closed. */}
          <View style={styles.titleGroup}>
            <Heading horizontalInset={TITLE_INSET}>Profile</Heading>
            <DemoHeaderMark />
          </View>
          <View style={styles.headerRight}>
            {!isEditing && (
              <TouchableOpacity
                onPress={handleEditPress}
                hitSlop={{ top: 12, bottom: 12, left: 8, right: 4 }}
                accessibilityRole="button"
                testID="profile-edit"
              >
                <Text style={styles.editButton}>Edit</Text>
              </TouchableOpacity>
            )}
            {(FeatureFlags.OFFLINE_TRANSLATION || FeatureFlags.VOICE_DICTATION) && (
              <View>
                <TouchableOpacity
                  onPress={() => setIsModelDownloadsSheetOpen(true)}
                  style={styles.settingsButton}
                  hitSlop={HEADER_ICON_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="AI model downloads"
                >
                  <Download size={22} color={theme.colors.text} strokeWidth={2} />
                </TouchableOpacity>
                {isAnyDownloading && (
                  <View style={styles.headerDownloadBadge}>
                    <DownloadProgressBadge
                      progress={totalProgress}
                      count={downloadCount}
                      size={20}
                      color={theme.colors.primary}
                      onPress={() => setIsModelDownloadsSheetOpen(true)}
                    />
                  </View>
                )}
              </View>
            )}
            <TouchableOpacity
              onPress={() => setIsSyncSheetOpen(true)}
              style={styles.settingsButton}
              hitSlop={HEADER_ICON_SLOP}
              accessibilityRole="button"
              accessibilityLabel="Sync status"
            >
              {isSyncActive ? (
                <Animated.View style={syncIconStyle}>
                  <RefreshCw size={22} color={theme.colors.primary} strokeWidth={2} />
                </Animated.View>
              ) : (
                <CloudCheck size={22} color={theme.colors.success} strokeWidth={2} />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setIsSettingsOpen(true)}
              style={styles.settingsButton}
              hitSlop={HEADER_ICON_SLOP}
              accessibilityRole="button"
              accessibilityLabel="Settings"
            >
              <Settings size={24} color={theme.colors.text} strokeWidth={2} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Content */}
        {/* The shared form layout: while editing, Save / Cancel stay in a footer above the tab
            bar (or the keyboard) instead of at the end of this long screen. */}
        <FormLayout
          scrollRef={profileScrollRef}
          // This screen sits in React Native's own SafeAreaView (it pads the bottom on iPhone).
          bottomInset={bottomChrome}
          contentContainerStyle={{ paddingBottom: theme.spacing.lg }}
          scrollProps={{ showsVerticalScrollIndicator: false }}
          testID="profile-scroll"
          footer={
            isEditing ? (
              <FormFooter
                onCancel={handleCancelPress}
                onSubmit={handleSavePress}
                submitLabel="Save Changes"
                submitting={isSaving}
                cancelTestID="profile-cancel"
                submitTestID="profile-save"
              />
            ) : undefined
          }
        >
          {/* Logout Button */}
          <View style={styles.logoutContainer}>
            <Button variant="destructive" size="lg" onPress={handleLogout}>
              Logout
            </Button>
            {/* On a demo whose banner was closed: the banner's "Leave the demo". */}
            <DemoLeaveButton />
          </View>

          {/* Active Downloads Section */}
          {isAnyDownloading && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Active Downloads</Text>
              <View style={styles.sectionContent}>
                {downloads.map(dl => {
                  const pctText = `${Math.round(dl.progress * 100)}%`;
                  const icon =
                    dl.type === 'voice' ? (
                      <Mic size={18} color={theme.colors.primary} />
                    ) : dl.type === 'translation' ? (
                      <Globe size={18} color={theme.colors.primary} />
                    ) : (
                      <Download size={18} color={theme.colors.primary} />
                    );
                  return (
                    <View key={dl.id} style={styles.downloadRow}>
                      <View style={styles.downloadRowLeft}>
                        <View style={styles.downloadRowIcon}>{icon}</View>
                        <Text style={styles.downloadRowLabel} numberOfLines={1}>
                          {dl.label}
                        </Text>
                      </View>
                      <View style={styles.downloadRowRight}>
                        <View style={styles.downloadProgressBarBg}>
                          <View
                            style={[
                              styles.downloadProgressBarFill,
                              {
                                width: `${Math.round(dl.progress * 100)}%`,
                                backgroundColor: theme.colors.primary,
                              },
                            ]}
                          />
                        </View>
                        <Text style={styles.downloadRowPct}>{pctText}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* Profile Avatar - Now tappable */}
          <View style={styles.avatarSection}>
            <TouchableOpacity
              style={styles.avatarTouchable}
              onPress={() => {
                if (demoUploadNotice()) return;
                setIsPhotoUploadSheetOpen(true);
              }}
              activeOpacity={0.8}
            >
              {hasProfileImage ? (
                <Image
                  source={{ uri: formData.image ?? undefined }}
                  style={styles.avatarImage}
                />
              ) : (
                <View style={styles.avatarContainer}>
                  {/* Initials sit in a fixed circle: they never grow past it (audit M10). */}
                  <Text
                    style={styles.avatarText}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.5}
                    maxFontSizeMultiplier={1}
                  >
                    {formData.firstName.charAt(0)}
                    {formData.lastName.charAt(0)}
                  </Text>
                </View>
              )}
              <View style={styles.avatarCameraOverlay}>
                <Camera size={16} color="#fff" />
              </View>
            </TouchableOpacity>
            <Text style={styles.userName}>
              {isClinician(formData.accountType) ? 'Dr. ' : ''}
              {formData.firstName} {formData.lastName}
            </Text>
            <Text style={styles.userEmail}>{formData.email}</Text>
            {user?.isAdmin && (
              <View style={styles.adminBadge}>
                <Text style={styles.adminBadgeText}>Admin</Text>
              </View>
            )}
          </View>

          {/* Personal Information */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Personal Information</Text>
            <View style={styles.sectionContent}>
              {isEditing ? (
                <>
                  {renderEditableField(
                    'First Name',
                    'firstName',
                    'Enter first name',
                  )}
                  {renderEditableField(
                    'Last Name',
                    'lastName',
                    'Enter last name',
                  )}
                </>
              ) : (
                <>
                  {renderReadOnlyField(
                    'Name',
                    `${formData.firstName} ${formData.lastName}`,
                  )}
                </>
              )}

              {renderGenderPicker()}

              {renderReadOnlyField('Date of Birth', formatDate(formData.dob))}

              {isEditing
                ? renderEditableField('City', 'city', 'Enter city')
                : renderReadOnlyField('City', formData.city || 'Not specified')}
            </View>
          </View>

          {/* Professional Details */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Professional Details</Text>
            <View style={styles.sectionContent}>
              {/* On a demo, for a visitor's own account: what it is, and its admin rights. */}
              <DemoAccountBox />
              {renderAccountTypePicker()}

              {renderChipListWithAdd(
                'Languages',
                formData.languages || [],
                isEditing ? removeLanguage : undefined,
                isEditing ? () => setIsLanguagePickerOpen(true) : undefined,
              )}

              {renderChipListWithAdd(
                'Countries',
                formData.countries || [],
                isEditing ? removeCountry : undefined,
                isEditing ? () => setIsCountryPickerOpen(true) : undefined,
              )}

              {isDoctor && isAdmin &&
                renderChipListWithAdd(
                  'Specialties',
                  formData.doctorSpecialty || [],
                  isEditing ? removeSpecialty : undefined,
                  isEditing ? () => setIsSpecialtyPickerOpen(true) : undefined,
                  undefined,
                  false,
                  specialtyRemoval(formData.accountType, formData.doctorSpecialty).hint,
                )}
              {/* A Triage account keeps its specialties (admins switch people between the two),
                  so they stay listed and removable while there are any. */}
              {(isDoctor || (profile.doctorSpecialty?.length ?? 0) > 0) && !isAdmin &&
                renderChipListWithAdd(
                  'Specialties',
                  profile.doctorSpecialty || [],
                  confirmRemoveSpecialty,
                  undefined,
                  renderRequestRow('doctorSpecialty'),
                  true,
                  specialtyRemoval(profile.accountType, profile.doctorSpecialty).hint,
                )}
            </View>
          </View>

          {/* History of profile changes: collapsed, paged */}
          <ProfileLogSection userId={user?.id || ''} refreshKey={logRefreshKey} />

          {/* My Missions */}
          {shouldShowMissionsSection && (
            <View
              style={styles.section}
              onLayout={(e) => {
                missionsSectionY.current = e.nativeEvent.layout.y;
                if (Date.now() < missionsScrollUntil.current) scrollToMissions();
              }}
            >
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitle}>{missionWords.myTitle}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  {shouldUseMissionFallback && (
                    <View style={styles.syncBadge}>
                      <ActivityIndicator size="small" color={theme.colors.primary} />
                      <Text style={styles.syncBadgeText}>Syncing assignments…</Text>
                    </View>
                  )}
                  <TouchableOpacity
                    onPress={() => setIsMissionEnrollmentOpen(true)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel={missionWords.editLabel}
                  >
                    <Pencil size={18} color={theme.colors.primary} />
                  </TouchableOpacity>
                </View>
              </View>
              <View style={styles.sectionContent}>
                {missionSectionLoading && missionsToRender.length === 0 ? (
                  <Text style={styles.menuItemSubtitle}>
                    {missionWords.syncLoading}
                  </Text>
                ) : missionsToRender.length === 0 ? (
                  <Text style={styles.menuItemSubtitle}>
                    {missionWords.notEnrolledTapPencil}
                  </Text>
                ) : missionsToRender.map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    style={styles.menuItem}
                    onPress={() => setSelectedMission(m)}
                  >
                    <View style={styles.menuItemLeft}>
                      <View
                        style={[
                          styles.menuItemIcon,
                          { backgroundColor: theme.colors.primary + '15' },
                        ]}
                      >
                        <Globe size={20} color={theme.colors.primary} />
                      </View>
                      <View>
                        <Text style={styles.menuItemTitle}>{m.name}</Text>
                        <Text style={styles.menuItemSubtitle}>
                          {m.country}{m.city ? `, ${m.city}` : ''}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          {/* Security Section. Not on a demo: its accounts are shared, so there are no
              passkeys or authenticator apps to set up. */}
          {!isDemo && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Security</Text>
            <View style={styles.sectionContent}>
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => setIs2faExpanded(prev => !prev)}
                activeOpacity={0.7}
              >
                <View style={styles.menuItemLeft}>
                  <View
                    style={[
                      styles.menuItemIcon,
                      { backgroundColor: theme.colors.primary + '15' },
                    ]}
                  >
                    <ShieldCheck size={20} color={theme.colors.primary} />
                  </View>
                  <View>
                    <Text style={styles.menuItemTitle}>Manage 2FA</Text>
                    <Text style={styles.menuItemSubtitle}>
                      Passkeys & authenticator app
                    </Text>
                  </View>
                </View>
                <Text style={{ fontSize: 16, color: theme.colors.textSecondary }}>
                  {is2faExpanded ? '▲' : '▼'}
                </Text>
              </TouchableOpacity>

              {is2faExpanded && (
                <>
                  <TouchableOpacity
                    style={[styles.menuItem, { paddingLeft: spacing.xl }]}
                    onPress={() => setIsPasskeySheetOpen(true)}
                  >
                    <View style={styles.menuItemLeft}>
                      <View
                        style={[
                          styles.menuItemIcon,
                          { backgroundColor: theme.colors.primary + '15' },
                        ]}
                      >
                        <Key size={20} color={theme.colors.primary} />
                      </View>
                      <View>
                        <Text style={styles.menuItemTitle}>Passkey Management</Text>
                        <Text style={styles.menuItemSubtitle}>
                          Manage your secure sign-in methods
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.menuItem, { paddingLeft: spacing.xl }]}
                    onPress={() => setIsTotpSheetOpen(true)}
                  >
                    <View style={styles.menuItemLeft}>
                      <View
                        style={[
                          styles.menuItemIcon,
                          { backgroundColor: theme.colors.primary + '15' },
                        ]}
                      >
                        <ShieldCheck size={20} color={theme.colors.primary} />
                      </View>
                      <View>
                        <Text style={styles.menuItemTitle}>Authenticator App</Text>
                        <Text style={styles.menuItemSubtitle}>
                          Manage two-factor authentication
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                </>
              )}

              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => setIsChangePasswordOpen(true)}
                activeOpacity={0.7}
                accessibilityRole="button"
              >
                <View style={styles.menuItemLeft}>
                  <View
                    style={[
                      styles.menuItemIcon,
                      { backgroundColor: theme.colors.primary + '15' },
                    ]}
                  >
                    <KeyRound size={20} color={theme.colors.primary} />
                  </View>
                  <View>
                    <Text style={styles.menuItemTitle}>Change password</Text>
                    <Text style={styles.menuItemSubtitle}>
                      Signs out your other phones and browsers
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            </View>
          </View>
          )}

          {/* AI Model Downloads Section */}
          {(FeatureFlags.OFFLINE_TRANSLATION || FeatureFlags.VOICE_DICTATION) && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>AI Models</Text>
              <View style={styles.sectionContent}>
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => setIsModelDownloadsSheetOpen(true)}
                >
                  <View style={styles.menuItemLeft}>
                    <View
                      style={[
                        styles.menuItemIcon,
                        { backgroundColor: theme.colors.primary + '15' },
                      ]}
                    >
                      <Download size={20} color={theme.colors.primary} />
                    </View>
                    <View>
                      <Text style={styles.menuItemTitle}>
                        AI Model Downloads
                      </Text>
                      <Text style={styles.menuItemSubtitle}>
                        Translation & voice dictation models
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* MedGemma on this phone (Beta): test builds only */}
          {showMedGemmaOnDevice && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>MedGemma</Text>
              <View style={styles.sectionContent}>
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => setIsMedGemmaOnDeviceOpen(true)}
                  testID="medgemma-on-device-row"
                >
                  <View style={styles.menuItemLeft}>
                    <View
                      style={[
                        styles.menuItemIcon,
                        { backgroundColor: theme.colors.primary + '15' },
                      ]}
                    >
                      <Cpu size={20} color={theme.colors.primary} />
                    </View>
                    <View>
                      <Text style={styles.menuItemTitle}>
                        {ON_DEVICE_WORDS.row} ({ON_DEVICE_WORDS.beta})
                      </Text>
                      <Text style={styles.menuItemSubtitle}>
                        {ON_DEVICE_WORDS.rowSubtitle}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Medical License Section (Doctors only) */}
          {isDoctor && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Medical License</Text>
              <View style={styles.sectionContent}>
                <TouchableOpacity
                  style={styles.menuItem}
                  onPress={() => setIsMedicalLicenseSheetOpen(true)}
                >
                  <View style={styles.menuItemLeft}>
                    <View
                      style={[
                        styles.menuItemIcon,
                        { backgroundColor: theme.colors.success + '15' },
                      ]}
                    >
                      <FileText size={20} color={theme.colors.success} />
                    </View>
                    <View>
                      <Text style={styles.menuItemTitle}>
                        View & Upload Licenses
                      </Text>
                      <Text style={styles.menuItemSubtitle}>
                        Manage your medical credentials
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Feedback & Support */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Feedback & Support</Text>
            <View style={styles.sectionContent}>
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => setIsFeedbackSheetOpen(true)}
              >
                <View style={styles.menuItemLeft}>
                  <View
                    style={[
                      styles.menuItemIcon,
                      { backgroundColor: theme.colors.primary + '15' },
                    ]}
                  >
                    <MessageSquare size={20} color={theme.colors.primary} />
                  </View>
                  <View>
                    <Text style={styles.menuItemTitle}>Submit Feedback</Text>
                    <Text style={styles.menuItemSubtitle}>
                      Report bugs, request features, or ask questions
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => setIsMyFeedbackSheetOpen(true)}
              >
                <View style={styles.menuItemLeft}>
                  <View
                    style={[
                      styles.menuItemIcon,
                      { backgroundColor: theme.colors.info + '15' },
                    ]}
                  >
                    <MessageSquare size={20} color={theme.colors.info} />
                  </View>
                  <View>
                    <Text style={styles.menuItemTitle}>My Submissions</Text>
                    <Text style={styles.menuItemSubtitle}>
                      View your feedback history and responses
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          {/* Developer Tools */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Developer Tools</Text>
            <View style={styles.sectionContent}>
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => setIsAudioRecorderTestSheetOpen(true)}
              >
                <View style={styles.menuItemLeft}>
                  <View
                    style={[
                      styles.menuItemIcon,
                      { backgroundColor: theme.colors.textSecondary + '15' },
                    ]}
                  >
                    <Mic size={20} color={theme.colors.textSecondary} />
                  </View>
                  <View>
                    <Text style={styles.menuItemTitle}>Audio Recorder Test</Text>
                    <Text style={styles.menuItemSubtitle}>
                      Test microphone recording and playback
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            </View>
          </View>

          <AppVersionFooter />
        </FormLayout>

        {/* Settings Sheet */}
        <SettingsSheet
          visible={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
        />

        {/* Passkey Management Sheet */}
        <PasskeyManagementSheet
          visible={isPasskeySheetOpen}
          onClose={() => setIsPasskeySheetOpen(false)}
          userEmail={formData.email}
        />

        {/* Change Password Sheet */}
        <ChangePasswordSheet
          visible={isChangePasswordOpen}
          onClose={() => setIsChangePasswordOpen(false)}
        />

        {/* TOTP Authenticator Management Sheet */}
        <TotpManagementSheet
          visible={isTotpSheetOpen}
          onClose={() => setIsTotpSheetOpen(false)}
          userEmail={formData.email}
        />

        {/* Medical License Sheet */}
        <MedicalLicenseSheet
          visible={isMedicalLicenseSheetOpen}
          onClose={() => setIsMedicalLicenseSheetOpen(false)}
          userId={user?.id || ''}
          onUploadPress={() => {
            if (demoUploadNotice()) return;
            setIsMedicalLicenseSheetOpen(false);
            setIsMedicalLicenseUploadSheetOpen(true);
          }}
        />

        {/* Medical License Upload Sheet */}
        <MedicalLicenseUploadSheet
          visible={isMedicalLicenseUploadSheetOpen}
          onClose={() => setIsMedicalLicenseUploadSheetOpen(false)}
          onSuccess={() => {
            setIsMedicalLicenseUploadSheetOpen(false);
            setIsMedicalLicenseSheetOpen(true);
          }}
        />

        {/* Photo Upload Sheet */}
        <PhotoUploadSheet
          visible={isPhotoUploadSheetOpen}
          onClose={() => setIsPhotoUploadSheetOpen(false)}
          hasExistingPhoto={hasProfileImage}
          onPhotoUpdated={handlePhotoUpdated}
        />

        {/* Language Picker Sheet */}
        <LanguagePickerSheet
          visible={isLanguagePickerOpen}
          onClose={() => setIsLanguagePickerOpen(false)}
          selectedLanguages={formData.languages || []}
          onSelectionChange={handleLanguageSelectionChange}
        />

        {/* Country Picker Sheet */}
        <CountryPickerSheet
          visible={isCountryPickerOpen}
          onClose={() => setIsCountryPickerOpen(false)}
          selectedCountries={formData.countries || []}
          onSelectionChange={handleCountrySelectionChange}
        />

        {/* Account type / specialties change request (non-admins) */}
        <ProfileChangeRequestSheet
          field={requestField}
          onClose={() => setRequestField(null)}
          currentValue={
            requestField === 'doctorSpecialty'
              ? profile?.doctorSpecialty ?? []
              : profile?.accountType
          }
          pending={requestField ? pendingRequests[requestField] : null}
          onSubmit={submitChangeRequest}
        />

        {/* Specialty Picker Sheet */}
        <SpecialtyPickerSheet
          visible={isSpecialtyPickerOpen}
          onClose={() => setIsSpecialtyPickerOpen(false)}
          selectedSpecialties={formData.doctorSpecialty || []}
          onSelectionChange={handleSpecialtySelectionChange}
        />

        {/* AI Model Downloads Sheet */}
        <ModelDownloadsSheet
          visible={isModelDownloadsSheetOpen}
          onClose={() => setIsModelDownloadsSheetOpen(false)}
        />

        {/* MedGemma on this phone (Beta). Required here so its imports load only in test builds. */}
        {showMedGemmaOnDevice &&
          React.createElement(
            (require('./components/MedGemmaOnDeviceScreen') as typeof import('./components/MedGemmaOnDeviceScreen'))
              .MedGemmaOnDeviceScreen,
            { visible: isMedGemmaOnDeviceOpen, onClose: () => setIsMedGemmaOnDeviceOpen(false) },
          )}

        {/* Audio Recorder Test Sheet */}
        <AudioRecorderTestSheet
          visible={isAudioRecorderTestSheetOpen}
          onClose={() => setIsAudioRecorderTestSheetOpen(false)}
        />

        {/* Feedback Sheet */}
        <FeedbackSheet
          visible={isFeedbackSheetOpen}
          onClose={() => {
            setIsFeedbackSheetOpen(false);
            setFeedbackPrefill(undefined);
          }}
          prefill={feedbackPrefill}
        />

        {/* My Feedback Sheet */}
        <MyFeedbackSheet
          visible={isMyFeedbackSheetOpen}
          onClose={() => setIsMyFeedbackSheetOpen(false)}
        />

        {/* Mission Info Sheet */}
        <MissionInfoSheet
          visible={!!selectedMission}
          onClose={() => setSelectedMission(null)}
          mission={selectedMission}
        />

        {/* Mission Enrollment Sheet (join requests + self-serve leave) */}
        <MissionEnrollmentSheet
          visible={isMissionEnrollmentOpen}
          onClose={() => setIsMissionEnrollmentOpen(false)}
          myMissions={userMissionIds ? myMissions : []}
          allMissions={allMissions}
          onOpenMission={(mission) => {
            setIsMissionEnrollmentOpen(false);
            setSelectedMission(mission);
          }}
        />

        {/* Sync Status Sheet */}
        <SyncStatusSheet
          visible={isSyncSheetOpen}
          onClose={() => setIsSyncSheetOpen(false)}
          onReportIssue={(diagnostics) => {
            setIsSyncSheetOpen(false);
            setFeedbackPrefill({
              category: 'offline_access',
              title: 'Sync Connection Failed',
              description: formatDiagnosticsDescription(diagnostics),
              platform: 'mobile',
              mobilePlatform: Platform.OS,
              appSections: ['user_profile'],
              syncDiagnostics: diagnostics,
            });
            setTimeout(() => setIsFeedbackSheetOpen(true), 300);
          }}
        />
      </View>
      {signOutSheet.sheet}
    </SafeAreaView>
  );
}

/** Header icons are 30 pt with 12 pt between them: 42 × 48 pt to touch (UI-16). */
const HEADER_ICON_SLOP = { top: 9, bottom: 9, left: 6, right: 6 };

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: spacing.base,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    titleGroup: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: spacing.sm,
      flexShrink: 1,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    editButton: {
      fontSize: typography.fontSize.base,
      fontWeight: typography.fontWeight.semibold,
      color: theme.colors.primary,
    },
    settingsButton: {
      padding: spacing.xs,
    },
    headerDownloadBadge: {
      position: 'absolute',
      top: -6,
      right: -6,
    },
    scrollView: {
      flex: 1,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingVertical: theme.spacing.massive,
    },
    loadingText: {
      marginTop: theme.spacing.base,
      fontSize: theme.typography.fontSize.md,
      color: theme.colors.textSecondary,
    },
    errorContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: theme.spacing.xxxl,
      paddingVertical: theme.spacing.massive,
    },
    errorIcon: {
      fontSize: theme.typography.fontSize.huge,
      marginBottom: theme.spacing.base,
    },
    errorText: {
      fontSize: theme.typography.fontSize.md,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      marginBottom: theme.spacing.xl,
    },
    avatarSection: {
      alignItems: 'center',
      paddingVertical: theme.spacing.xxl,
      paddingHorizontal: theme.spacing.lg,
      backgroundColor: theme.colors.surface,
      marginBottom: theme.spacing.base,
    },
    avatarTouchable: {
      position: 'relative',
      marginBottom: theme.spacing.base,
    },
    avatarContainer: {
      width: theme.sizes.avatar.xxl,
      height: theme.sizes.avatar.xxl,
      borderRadius: theme.sizes.avatar.xxl / 2,
      backgroundColor: theme.colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
      ...theme.shadows.md,
    },
    avatarImage: {
      width: theme.sizes.avatar.xxl,
      height: theme.sizes.avatar.xxl,
      borderRadius: theme.sizes.avatar.xxl / 2,
      ...theme.shadows.md,
    },
    avatarCameraOverlay: {
      position: 'absolute',
      bottom: 0,
      right: 0,
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: theme.colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 2,
      borderColor: theme.colors.surface,
    },
    avatarText: {
      fontSize: theme.typography.fontSize.massive,
      fontWeight: theme.typography.fontWeight.semibold,
      color: theme.colors.textInverse,
    },
    userName: {
      fontSize: theme.typography.fontSize.xxl,
      fontWeight: theme.typography.fontWeight.bold,
      color: theme.colors.text,
      marginBottom: theme.spacing.xs,
    },
    userEmail: {
      fontSize: theme.typography.fontSize.base,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.sm,
    },
    adminBadge: {
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.xs,
      borderRadius: theme.borderRadius.lg,
      backgroundColor: theme.palette.yellow[500],
      marginTop: theme.spacing.sm,
    },
    adminBadgeText: {
      fontSize: theme.typography.fontSize.sm,
      fontWeight: theme.typography.fontWeight.semibold,
      color: theme.palette.grey[900],
    },
    section: {
      marginBottom: theme.spacing.base,
    },
    sectionTitle: {
      fontSize: theme.typography.fontSize.md,
      fontWeight: theme.typography.fontWeight.semibold,
      color: theme.colors.textSecondary,
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.md,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    sectionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingRight: theme.spacing.lg,
    },
    syncBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
      backgroundColor: theme.colors.primary + '10',
      borderRadius: theme.borderRadius.pill,
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.xs,
    },
    syncBadgeText: {
      color: theme.colors.primary,
      fontSize: theme.typography.fontSize.sm,
      fontWeight: theme.typography.fontWeight.medium,
    },
    sectionContent: {
      backgroundColor: theme.colors.surface,
      paddingHorizontal: theme.spacing.lg,
    },
    fieldContainer: {
      paddingVertical: theme.spacing.base,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    fieldLabelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: theme.spacing.sm,
    },
    fieldLabel: {
      fontSize: theme.typography.fontSize.sm,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.sm,
      fontWeight: theme.typography.fontWeight.medium,
    },
    fieldValue: {
      fontSize: theme.typography.fontSize.md,
      color: theme.colors.text,
    },
    fieldValueRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    requestRow: {
      marginTop: theme.spacing.sm,
      gap: theme.spacing.xs,
      alignItems: 'flex-start',
    },
    requestPending: {
      fontSize: theme.typography.fontSize.sm,
      lineHeight: Math.round(theme.typography.fontSize.sm * 1.25),
      color: theme.colors.textSecondary,
    },
    requestButton: {
      alignSelf: 'flex-start',
    },
    requestButtons: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },

    input: {
      fontSize: theme.typography.fontSize.md,
      color: theme.colors.text,
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      backgroundColor: theme.colors.backgroundSecondary,
      borderRadius: theme.borderRadius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    pickerContainer: {
      flexDirection: 'row',
      gap: theme.spacing.sm,
      flexWrap: 'wrap',
    },
    pickerOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.base,
      borderRadius: theme.borderRadius.md,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface,
    },
    pickerOptionSelected: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    pickerOptionText: {
      fontSize: theme.typography.fontSize.base,
      color: theme.colors.text,
      fontWeight: theme.typography.fontWeight.medium,
    },
    pickerOptionTextSelected: {
      color: theme.colors.primaryForeground,
    },
    chipContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      paddingVertical: theme.spacing.xs + 2,
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.borderRadius.pill,
      gap: theme.spacing.xs + 2,
    },
    chipText: {
      fontSize: theme.typography.fontSize.base,
      color: theme.colors.secondaryForeground,
      fontWeight: theme.typography.fontWeight.medium,
    },
    chipRemove: {
      fontSize: theme.typography.fontSize.lg,
      color: theme.colors.secondaryForeground,
      fontWeight: theme.typography.fontWeight.semibold,
      lineHeight: theme.typography.fontSize.lg,
    },
    emptyChipText: {
      fontSize: theme.typography.fontSize.sm,
      color: theme.colors.textSecondary,
      fontStyle: 'italic',
    },
    lastSpecialtyHint: {
      marginTop: theme.spacing.xs,
      fontSize: theme.typography.fontSize.sm,
      lineHeight: Math.round(theme.typography.fontSize.sm * 1.25),
      color: theme.colors.textSecondary,
    },
    addChipButton: {
      padding: theme.spacing.xs,
      borderRadius: theme.borderRadius.full,
      backgroundColor: theme.colors.primary + '15',
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: theme.spacing.base,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    menuItemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    menuItemIcon: {
      width: 40,
      height: 40,
      borderRadius: theme.borderRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: theme.spacing.md,
    },
    menuItemTitle: {
      fontSize: theme.typography.fontSize.base,
      fontWeight: theme.typography.fontWeight.medium,
      color: theme.colors.text,
    },
    menuItemSubtitle: {
      fontSize: theme.typography.fontSize.sm,
      color: theme.colors.textSecondary,
      marginTop: theme.spacing.xs,
    },
    saveButton: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    saveButtonText: {
      color: theme.colors.primaryForeground,
    },
    logoutButton: {
      backgroundColor: theme.colors.error,
      borderColor: theme.colors.error,
      marginTop: theme.spacing.sm,
    },
    logoutButtonText: {
      color: theme.colors.textInverse,
    },
    logoutContainer: {
      paddingHorizontal: spacing.lg,
      marginBottom: spacing.base,
    },
    downloadRow: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      justifyContent: 'space-between' as const,
      paddingVertical: theme.spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    downloadRowLeft: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      flex: 1,
      marginRight: theme.spacing.md,
    },
    downloadRowIcon: {
      width: 28,
      height: 28,
      borderRadius: theme.borderRadius.sm,
      backgroundColor: theme.colors.primary + '15',
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      marginRight: theme.spacing.sm,
    },
    downloadRowLabel: {
      fontSize: theme.typography.fontSize.base,
      color: theme.colors.text,
      fontWeight: theme.typography.fontWeight.medium,
      flex: 1,
    },
    downloadRowRight: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      width: 120,
    },
    downloadProgressBarBg: {
      flex: 1,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.border,
      overflow: 'hidden' as const,
    },
    downloadProgressBarFill: {
      height: 6,
      borderRadius: 3,
    },
    downloadRowPct: {
      fontSize: theme.typography.fontSize.sm,
      color: theme.colors.textSecondary,
      fontWeight: theme.typography.fontWeight.medium,
      marginLeft: theme.spacing.sm,
      width: 36,
      textAlign: 'right' as const,
    },
  });
