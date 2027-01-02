// apps/mobile/src/components/SettingsSheet.tsx
// Settings bottom sheet for profile screen preferences

import { shown } from '../../i18n/words';
import React, { useEffect, useRef, useState } from 'react';
import { t } from '@firstline/shared/i18n';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StyleProp,
  ViewStyle,
  Alert,
  BackHandler,
  Platform,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { Bell, RefreshCw, Download, Sparkles, CircleHelp, Languages, GalleryHorizontalEnd, Rows3, MessageSquare, MessageCircle, UserCog, Moon, Phone, Save, X, FileText, Ruler, Compass, CalendarClock } from 'lucide-react-native';
import { BottomSheet } from '../../components/BottomSheet';
import { DataSettingsOnboardingSheet } from '../../components/DataSettingsOnboardingSheet';

import { AccountSwitcher } from '../../components/AccountSwitcher';
import { DeviceRegistration } from '../../components/DeviceRegistration';
import { StaffBotCard } from '../../components/StaffBotCard';
import { ServerSwitcher } from '../../components/ServerSwitcher';
import { START_HERE_LABEL, StartHereView, useStartHere } from '../../components/start-here';
import { betaBadgeLabelBeside } from '@firstline/shared/beta-features';
import { BetaBadge } from '../../components/patient-chart/anesthesia/parts';
import { useThemeColors } from '../../contexts/ThemeContext';
import { useAuth } from '../../contexts/AuthContext';
import { usePatientDataNetworkMode } from '../../hooks/usePatientDataNetworkMode';
import { useTranslationModelWifiOnly } from '../../hooks/useTranslationModelWifiOnly';
import { NetworkModeSwitch } from '../../components/ui/NetworkModeSwitch';
import { ToggleSwitch } from '../../components/ui/ToggleSwitch';
import { RadioCardField } from '../../components/form/RadioCardField';
import { usePatientChartViewPreference } from '../../hooks/usePatientChartViewPreference';
import { useCallTranscriptionMode } from '../../hooks/useCallTranscriptionMode';
import { useUnitSystem } from '../../hooks/useUnitSystem';
import type { UnitSystem } from '@firstline/shared/visits';
import { CallTranscription } from '../../native/NativeCallTranscription';
import {
  CALL_TRANSCRIPTION_MODE_DESCRIPTIONS,
  CALL_TRANSCRIPTION_MODE_LABELS,
  type CallTranscriptionMode,
} from '@firstline/shared/user';
import { useAppVersion } from '../../hooks/useAppVersion';
import { useNotificationPreferences } from '../../hooks/useNotificationPreferences';
import { useServerInfo } from '../../hooks/useServerInfo';
import { LanguagePicker } from '../../i18n/LanguagePicker';
import { FormatsFields } from './FormatsFields';
import { TimeDisplaySetting } from '../../components/my-cases/TimeDisplaySetting';
import { SURGERY_MODULE, useModule } from '../../hooks/useModule';
import { spacing, borderRadius, typography } from '../../utils/theme';
import { Button } from '../../components/ui/Button';
import { whatsNewSignals } from '../../whatsNew/signals';

interface SettingsSheetProps {
  visible: boolean;
  onClose: () => void;
}

interface SettingItemProps {
  icon: React.ReactNode;
  label: string;
  description?: string;
  onPress?: () => void;
  onInfoPress?: () => void;
  rightElement?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
}

const SettingItem: React.FC<SettingItemProps> = ({
  icon,
  label,
  description,
  onPress,
  onInfoPress,
  rightElement,
  containerStyle,
}) => {
  const colors = useThemeColors();
  const Component = onPress ? TouchableOpacity : View;

  return (
    <Component
      style={[
        styles.settingItem,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        containerStyle,
      ]}
      onPress={onPress}
      activeOpacity={onPress ? 0.7 : 1}
    >
      <View style={styles.settingLeft}>
        <View
          style={[
            styles.iconContainer,
            { backgroundColor: colors.primary + '15' },
          ]}
        >
          {icon}
        </View>
        <View style={styles.textContainer}>
          <View style={styles.labelRow}>
            <Text style={[styles.settingLabel, { color: colors.text }]}>
              {label}
            </Text>
            {onInfoPress && (
              <TouchableOpacity
                onPress={onInfoPress}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <CircleHelp size={16} color={colors.textSecondary} strokeWidth={2} />
              </TouchableOpacity>
            )}
          </View>
          {description && (
            <Text
              style={[
                styles.settingDescription,
                { color: colors.textSecondary },
              ]}
            >
              {description}
            </Text>
          )}
        </View>
      </View>
      {rightElement && <View style={styles.rightElement}>{rightElement}</View>}
    </Component>
  );
};

/**
 * What Android's Back does while Settings is on screen: 'to-the-list' from a page shown in
 * place of the list (Start here, the account switcher), 'close' from the list, 'none' when
 * Settings is closed or has a sheet of its own on top (Back is then not Settings' to answer).
 */
export function settingsBackStep(now: {
  visible: boolean;
  page: boolean;
  sheetOnTop: boolean;
}): 'none' | 'to-the-list' | 'close' {
  if (!now.visible || now.sheetOnTop) return 'none';
  return now.page ? 'to-the-list' : 'close';
}

/** Parse "HH:mm" string to a Date for the time picker */
const parseTimeToDate = (time: string): Date => {
  const [h, m] = (time || '00:00').split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
};

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  visible,
  onClose,
}) => {
  const colors = useThemeColors();
  const { user, startDataSync } = useAuth();
  const [showAccountSwitcher, setShowAccountSwitcher] = useState(false);
  const [showDataOnboarding, setShowDataOnboarding] = useState(false);
  // "Start here": a row only for accounts that have one (components/start-here decides). Its
  // page takes the place of the list inside this same sheet, with a way back to the list: one
  // sheet, so a step that leads into the app has one thing to close before the tab opens.
  const navigation = useNavigation();
  const startHere = useStartHere();
  // Start screen, time display and the Case list notices are the surgery module's rows
  // (org-modules seam, D9): hidden while the module is off.
  const surgeryOn = useModule(SURGERY_MODULE);
  const [showStartHere, setShowStartHere] = useState(false);
  const startHereContent = showStartHere ? startHere.content : null;
  // Settings closed, or nothing to show any more (the organization's switch went off): the
  // next opening starts on the list, and the page never comes back by itself.
  const startHereGone = showStartHere && (!visible || startHere.content === null);
  useEffect(() => {
    if (startHereGone) setShowStartHere(false);
  }, [startHereGone]);
  // Android's Back while Settings is open: from Start here (or the account switcher) to
  // the list, from the list out of Settings. Without this Back went to the screen
  // underneath and left the sheet open over it (seen on an emulator). The sheet Settings
  // opens over itself is left to its own close button: with it open this stays away.
  const backStep = settingsBackStep({
    visible,
    page: startHereContent !== null || showAccountSwitcher,
    sheetOnTop: showDataOnboarding,
  });
  const closeSettings = useRef(onClose);
  closeSettings.current = onClose;
  useEffect(() => {
    if (backStep === 'none') return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (backStep === 'to-the-list') {
        setShowStartHere(false);
        setShowAccountSwitcher(false);
      } else {
        closeSettings.current();
      }
      return true;
    });
    return () => subscription.remove();
  }, [backStep]);
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);
  const [editingQuietHours, setEditingQuietHours] = useState(false);
  const [draftStart, setDraftStart] = useState('22:00');
  const [draftEnd, setDraftEnd] = useState('07:00');

  const isAdmin = user?.isAdmin === true;
  const {
    wifiOnly: patientDataWifiOnly,
    setWifiOnly: setPatientDataWifiOnly,
  } = usePatientDataNetworkMode();
  const {
    wifiOnly: translationModelWifiOnly,
    setWifiOnly: setTranslationModelWifiOnly,
  } = useTranslationModelWifiOnly();
  const {
    chartView,
    setChartView,
  } = usePatientChartViewPreference();
  // Q74: metric or US units for heights, weights and temperatures (synced, offline-friendly).
  const { unitSystem, setUnitSystem } = useUnitSystem();

  const { mode: transcriptionMode, setMode: setTranscriptionMode } =
    useCallTranscriptionMode();

  // iOS 26+ only. Rather than hiding the setting on older devices — which just
  // looks like a missing feature — it is shown disabled with the reason.
  const [transcriptionSupport, setTranscriptionSupport] = useState<{
    supported: boolean;
    reason?: string;
  }>({ supported: false });

  useEffect(() => {
    let active = true;
    void CallTranscription.isSupported().then(result => {
      if (active) setTranscriptionSupport(result);
    });
    return () => {
      active = false;
    };
  }, []);
  const { displayVersion } = useAppVersion();
  const {
    prefs: notifPrefs,
    updatePref: updateNotifPref,
  } = useNotificationPreferences();
  const startScreen = notifPrefs.startScreen;
  // A server without an Apple push key (most self-hosted ones) can't reach
  // this phone through push; Telegram notices are the way to get told.
  const { applePush } = useServerInfo();

  const handleAccountSwitcherPress = () => {
    setShowAccountSwitcher(true);
  };

  const handleAccountSwitcherClose = () => {
    setShowAccountSwitcher(false);
  };

  const handleAccountTypeChanged = (newType: string, oldType: string) => {
    console.log(`Account type changed from ${oldType} to ${newType}`);
    setShowAccountSwitcher(false);
  };

  // Show account switcher view instead of settings list
  if (showAccountSwitcher) {
    return (
      <BottomSheet
        visible={visible}
        onClose={onClose}
        title="Switch Account Type"
        snapPoint={70}
        showHandle={true}
        showCloseButton={true}
      >
        <AccountSwitcher
          onClose={handleAccountSwitcherClose}
          onAccountTypeChanged={handleAccountTypeChanged}
        />
      </BottomSheet>
    );
  }

  return (
    <>
      <BottomSheet
        visible={visible}
        onClose={onClose}
        title={startHereContent ? START_HERE_LABEL : 'Settings'}
        snapPoint={70}
        showHandle={true}
        showCloseButton={true}
      >
        {startHereContent ? (
          <StartHereView
            content={startHereContent}
            isAdmin={startHere.isAdmin}
            back={{ label: t('Settings'), onPress: () => setShowStartHere(false) }}
            onOpenTab={(tab) => {
              // A step that leads into the app: Settings closes, then the tab opens.
              onClose();
              navigation.dispatch(CommonActions.navigate({ name: tab }));
            }}
          />
        ) : (
        <View style={styles.container}>
        {/* Getting started: "Start here", for accounts that have one */}
        {startHere.content && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
              GETTING STARTED
            </Text>
            <View style={styles.sectionContent}>
              <SettingItem
                icon={<Compass size={20} color={colors.primary} strokeWidth={2} />}
                label={START_HERE_LABEL}
                description={startHere.content.rowDescription}
                onPress={() => setShowStartHere(true)}
                rightElement={startHere.content.beta ? <BetaBadge label={betaBadgeLabelBeside(startHere.content.beta)} testID="settings-start-here-beta" /> : undefined}
              />
            </View>
          </View>
        )}

        {/* Admin Section - Only show for admin users */}
        {isAdmin && (
          <View style={styles.section}>
            <Text
              style={[styles.sectionTitle, { color: colors.textSecondary }]}
            >
              ADMIN
            </Text>
            <View style={styles.sectionContent}>
              <SettingItem
                icon={
                  <RefreshCw size={20} color={colors.primary} strokeWidth={2} />
                }
                label="Switch Account Type"
                description="Change between Clinician and Triage"
                onPress={handleAccountSwitcherPress}
              />
            </View>
          </View>
        )}

        {/* Appearance Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            APPEARANCE
          </Text>
          <View style={styles.sectionContent}>
            <RadioCardField
              label="Patient Chart Layout"
              value={chartView}
              onChange={(value) => void setChartView(value as 'tabs' | 'dashboard')}
              direction="horizontal"
              size="small"
              options={[
                {
                  label: t('Tabs'),
                  value: 'tabs',
                  description: t('Classic tab navigation'),
                  icon: <GalleryHorizontalEnd size={20} color={colors.primary} strokeWidth={2} />,
                },
                {
                  label: t('Dashboard'),
                  value: 'dashboard',
                  description: t('Summary cards with sheets'),
                  icon: <Rows3 size={20} color={colors.primary} strokeWidth={2} />,
                },
              ]}
            />
            <RadioCardField
              label="Units"
              helperText="How heights, weights and temperatures show to you. Others see their own units. Values stay saved as entered."
              value={unitSystem}
              onChange={(value) => void setUnitSystem(value as UnitSystem)}
              direction="horizontal"
              size="small"
              options={[
                {
                  label: t('Metric'),
                  value: 'metric',
                  description: 'kg, cm, °C',
                  icon: <Ruler size={20} color={colors.primary} strokeWidth={2} />,
                },
                {
                  label: 'US',
                  value: 'us',
                  description: 'lb, ft/in, °F',
                  icon: <Ruler size={20} color={colors.primary} strokeWidth={2} />,
                },
              ]}
            />
            {/* Numbers, dates and clock: each person's own (docs/features/languages README D21). */}
            <FormatsFields />
            {/* Draws nothing unless more than one language is offered (docs/features/languages). */}
            <LanguagePicker />
            {surgeryOn ? (
              <>
                <RadioCardField
                  label="Start screen"
                  helperText="What the app opens on. Takes effect the next time the app starts."
                  value={startScreen}
                  onChange={(value) => void updateNotifPref('startScreen', value)}
                  direction="horizontal"
                  size="small"
                  options={[
                    {
                      label: 'Home',
                      value: 'dashboard',
                      description: 'As before',
                      icon: <Rows3 size={20} color={colors.primary} strokeWidth={2} />,
                    },
                    {
                      label: 'My cases',
                      value: 'my_cases',
                      description: "Today's operations",
                      icon: <CalendarClock size={20} color={colors.primary} strokeWidth={2} />,
                    },
                  ]}
                />
                <TimeDisplaySetting userId={user?.id ? String(user.id) : null} />
              </>
            ) : null}
          </View>
        </View>

        {/* Consultations Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            CONSULTATIONS
          </Text>
          <View style={styles.sectionContent}>
            {transcriptionSupport.supported ? (
              <RadioCardField
                label="Write notes from video calls"
                helperText="Speech is processed on this phone and never sent to a server. The patient is asked separately, before each call — transcription only runs if they agree."
                value={transcriptionMode}
                onChange={value =>
                  void setTranscriptionMode(value as CallTranscriptionMode)
                }
                direction="vertical"
                size="small"
                options={[
                  {
                    label: shown(CALL_TRANSCRIPTION_MODE_LABELS.off),
                    value: 'off',
                    description: shown(CALL_TRANSCRIPTION_MODE_DESCRIPTIONS.off),
                  },
                  {
                    label: shown(CALL_TRANSCRIPTION_MODE_LABELS.post_call),
                    value: 'post_call',
                    description: shown(CALL_TRANSCRIPTION_MODE_DESCRIPTIONS.post_call),
                  },
                  {
                    label: shown(CALL_TRANSCRIPTION_MODE_LABELS.live),
                    value: 'live',
                    description: shown(CALL_TRANSCRIPTION_MODE_DESCRIPTIONS.live),
                  },
                ]}
              />
            ) : (
              <SettingItem
                icon={<FileText size={20} color={colors.textTertiary} />}
                label="Write notes from video calls"
                description={
                  transcriptionSupport.reason ??
                  'Not available on this device.'
                }
                rightElement={null}
              />
            )}
          </View>
        </View>

        {/* Notifications Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            NOTIFICATIONS
          </Text>
          <View style={styles.sectionContent}>
            <StaffBotCard />
            <SettingItem
              icon={<Bell size={20} color={colors.primary} strokeWidth={2} />}
              label="Push Notifications"
              description="Receive push notifications on your device"
              rightElement={
                <ToggleSwitch
                  value={notifPrefs.pushEnabled}
                  onValueChange={(v: boolean) => void updateNotifPref('pushNotificationsEnabled', v)}
                />
              }
            />
            <SettingItem
              icon={<MessageSquare size={20} color={notifPrefs.pushEnabled ? colors.primary : colors.textTertiary} strokeWidth={2} />}
              label="Internal Messages"
              description="Messages from your care team in internal threads"
              rightElement={
                <ToggleSwitch
                  value={notifPrefs.pushEnabled && notifPrefs.notifyInternalMessages}
                  onValueChange={(v: boolean) => { if (notifPrefs.pushEnabled) void updateNotifPref('notifyInternalMessages', v); }}
                  disabled={!notifPrefs.pushEnabled}
                />
              }
            />
            <SettingItem
              icon={<MessageCircle size={20} color={notifPrefs.pushEnabled ? colors.primary : colors.textTertiary} strokeWidth={2} />}
              label="Patient Messages"
              description="Messages from patients on Telegram threads you're participating in"
              rightElement={
                <ToggleSwitch
                  value={notifPrefs.pushEnabled && notifPrefs.notifyPatientMessages}
                  onValueChange={(v: boolean) => { if (notifPrefs.pushEnabled) void updateNotifPref('notifyPatientMessages', v); }}
                  disabled={!notifPrefs.pushEnabled}
                />
              }
            />
            <SettingItem
              icon={<UserCog size={20} color={notifPrefs.pushEnabled ? colors.primary : colors.textTertiary} strokeWidth={2} />}
              label="Patient Actions"
              description="New patient registrations, specialty assignments, and care team changes"
              rightElement={
                <ToggleSwitch
                  value={notifPrefs.pushEnabled && notifPrefs.notifyPatientActions}
                  onValueChange={(v: boolean) => { if (notifPrefs.pushEnabled) void updateNotifPref('notifyPatientActions', v); }}
                  disabled={!notifPrefs.pushEnabled}
                />
              }
            />
            {surgeryOn ? (
              <SettingItem
                icon={<CalendarClock size={20} color={notifPrefs.pushEnabled ? colors.primary : colors.textTertiary} strokeWidth={2} />}
                label="Case list"
                description="Put on or taken off a case, a published list, someone asking who can take a case"
                rightElement={
                  <ToggleSwitch
                    value={notifPrefs.pushEnabled && notifPrefs.notifyCaseList}
                    onValueChange={(v: boolean) => { if (notifPrefs.pushEnabled) void updateNotifPref('notifyCaseList', v); }}
                    disabled={!notifPrefs.pushEnabled}
                  />
                }
              />
            ) : null}
            <SettingItem
              icon={<Phone size={20} color={notifPrefs.pushEnabled ? colors.primary : colors.textTertiary} strokeWidth={2} />}
              label="Staff Calls"
              description="Incoming audio calls from colleagues"
              onInfoPress={() =>
                Alert.alert(
                  'Staff Calls',
                  'Live calls from colleagues ring your device even during quiet hours — the caller has to confirm the interruption first.\n\nTurning this off is the only way to be unreachable by call. Colleagues will see "not reachable" rather than a ring that never lands.',
                )
              }
              rightElement={
                <ToggleSwitch
                  value={notifPrefs.pushEnabled && notifPrefs.notifyCalls}
                  onValueChange={(v: boolean) => { if (notifPrefs.pushEnabled) void updateNotifPref('notifyCalls', v); }}
                  disabled={!notifPrefs.pushEnabled}
                />
              }
            />
            <SettingItem
              icon={<Moon size={20} color={colors.primary} strokeWidth={2} />}
              label="Quiet Hours"
              description="Pause push notifications during set hours"
              onInfoPress={() =>
                Alert.alert(
                  'Quiet Hours',
                  'When enabled, push notifications are paused during the set hours. Notifications will still appear in-app — only push delivery is paused.\n\nLive calls from staff are the exception: they still ring.',
                )
              }
              rightElement={
                <ToggleSwitch
                  value={notifPrefs.quietHoursEnabled}
                  onValueChange={(v: boolean) => void updateNotifPref('quietHoursEnabled', v)}
                />
              }
            />
            {notifPrefs.quietHoursEnabled && !editingQuietHours && (
              <TouchableOpacity
                style={[styles.quietHoursContainer, { borderColor: colors.border }]}
                onPress={() => {
                  setDraftStart(notifPrefs.quietHoursStart);
                  setDraftEnd(notifPrefs.quietHoursEnd);
                  setEditingQuietHours(true);
                }}
                activeOpacity={0.7}
              >
                <View style={styles.quietHoursRow}>
                  <Text style={[styles.quietHoursLabel, { color: colors.textSecondary }]}>From</Text>
                  <Text style={[styles.timeDisplay, { color: colors.text }]}>
                    {notifPrefs.quietHoursStart}
                  </Text>
                  <Text style={[styles.quietHoursLabel, { color: colors.textSecondary }]}>to</Text>
                  <Text style={[styles.timeDisplay, { color: colors.text }]}>
                    {notifPrefs.quietHoursEnd}
                  </Text>
                </View>
                <Text style={[styles.quietHoursTimezone, { color: colors.textSecondary }]}>
                  {notifPrefs.quietHoursTimezone} · Tap to edit
                </Text>
              </TouchableOpacity>
            )}
            {notifPrefs.quietHoursEnabled && editingQuietHours && (
              <View style={[styles.quietHoursContainer, { borderColor: colors.primary }]}>
                <View style={styles.quietHoursRow}>
                  <Text style={[styles.quietHoursLabel, { color: colors.text }]}>Start</Text>
                  <Button
                    variant="outline"
                    onPress={() => setShowStartPicker(true)}
                    accessibilityLabel={`Start ${draftStart}`}
                    testID="quiet-hours-start"
                  >
                    {draftStart}
                  </Button>
                  <Text style={[styles.quietHoursLabel, { color: colors.text }]}>End</Text>
                  <Button
                    variant="outline"
                    onPress={() => setShowEndPicker(true)}
                    accessibilityLabel={`End ${draftEnd}`}
                    testID="quiet-hours-end"
                  >
                    {draftEnd}
                  </Button>
                </View>
                <Text style={[styles.quietHoursTimezone, { color: colors.textSecondary }]}>
                  Timezone: {notifPrefs.quietHoursTimezone}
                </Text>
                {showStartPicker && (
                  <DateTimePicker
                    mode="time"
                    value={parseTimeToDate(draftStart)}
                    onChange={(_, date) => {
                      setShowStartPicker(Platform.OS === 'ios');
                      if (date) {
                        const h = String(date.getHours()).padStart(2, '0');
                        const m = String(date.getMinutes()).padStart(2, '0');
                        setDraftStart(`${h}:${m}`);
                      }
                    }}
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  />
                )}
                {showEndPicker && (
                  <DateTimePicker
                    mode="time"
                    value={parseTimeToDate(draftEnd)}
                    onChange={(_, date) => {
                      setShowEndPicker(Platform.OS === 'ios');
                      if (date) {
                        const h = String(date.getHours()).padStart(2, '0');
                        const m = String(date.getMinutes()).padStart(2, '0');
                        setDraftEnd(`${h}:${m}`);
                      }
                    }}
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  />
                )}
                <View style={styles.quietHoursActions}>
                  <Button
                    variant="outline"
                    leftIcon={X}
                    onPress={() => {
                      setEditingQuietHours(false);
                      setShowStartPicker(false);
                      setShowEndPicker(false);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    leftIcon={Save}
                    onPress={() => {
                      void updateNotifPref('quietHoursStart', draftStart);
                      void updateNotifPref('quietHoursEnd', draftEnd);
                      setEditingQuietHours(false);
                      setShowStartPicker(false);
                      setShowEndPicker(false);
                    }}
                  >
                    Save
                  </Button>
                </View>
              </View>
            )}
          </View>
        </View>

        {/* Data & Storage Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            DATA & STORAGE
          </Text>
          <View style={styles.sectionContent}>
            <SettingItem
              icon={<Download size={20} color={colors.primary} strokeWidth={2} />}
              label="Download Data on WiFi Only"
              description="Patient records, messages, notes, and photos"
              onInfoPress={() =>
                Alert.alert(
                  'Patient Data Sync',
                  'Controls downloading of all patient data for offline access:\n\n\u2022 Patient records & demographics\n\u2022 Clinical notes & visit history\n\u2022 Internal team messages\n\u2022 Telegram patient messages\n\u2022 Prescriptions & medication orders\n\u2022 Patient photos & media\n\u2022 Notifications\n\nWhen enabled, all data syncs only over WiFi to save cellular data. You can still read and write offline \u2014 changes sync when WiFi is available.',
                )
              }
              rightElement={
                <NetworkModeSwitch
                  value={patientDataWifiOnly}
                  onValueChange={setPatientDataWifiOnly}
                />
              }
            />
            <SettingItem
              icon={<Languages size={20} color={colors.primary} strokeWidth={2} />}
              label="Download AI Models on WiFi Only"
              description="Control cellular usage for translation and voice dictation models"
              rightElement={
                <NetworkModeSwitch
                  value={translationModelWifiOnly}
                  onValueChange={setTranslationModelWifiOnly}
                />
              }
            />
          </View>
        </View>

        {/* Server Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            SERVER
          </Text>
          <View style={styles.sectionContent}>
            <ServerSwitcher onClose={onClose} />
          </View>
        </View>

        {/* Debug Section */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            DEBUG
          </Text>
          <View style={styles.sectionContent}>
            <SettingItem
              icon={<RefreshCw size={20} color={colors.primary} strokeWidth={2} />}
              label="Open Data Onboarding"
              description="Re-open first-login data settings sheet"
              onPress={() => setShowDataOnboarding(true)}
            />
            <SettingItem
              icon={<Sparkles size={20} color={colors.primary} strokeWidth={2} />}
              label="Show What's new"
              description="Open the What's new sheet, whatever was read before"
              onPress={() => {
                // Settings closes first; the sheet opens once it has left (no sheet over a sheet).
                onClose();
                whatsNewSignals.force();
              }}
            />
            {applePush && <DeviceRegistration />}
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: colors.textSecondary }]}>
            Firstline {displayVersion}
          </Text>
        </View>
        </View>
        )}
      </BottomSheet>
      <DataSettingsOnboardingSheet
        visible={showDataOnboarding}
        onClose={() => setShowDataOnboarding(false)}
        onComplete={(payload) => {
          void startDataSync({
            queuedModelDownloads: payload.queuedModelDownloads,
            translationModelWifiOnly: payload.translationModelWifiOnly,
          });
        }}
      />
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: spacing.xl,
  },
  section: {
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: typography.fontSize.xs,
    fontWeight: typography.fontWeight.semibold,
    letterSpacing: 0.5,
    marginBottom: spacing.sm,
  },
  sectionContent: {
    gap: spacing.sm,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconContainer: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textContainer: {
    marginLeft: spacing.md,
    flex: 1,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  settingLabel: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
    marginBottom: 2,
  },
  settingDescription: {
    fontSize: typography.fontSize.xs,
  },
  rightElement: {
    marginLeft: spacing.md,
  },
  footer: {
    alignItems: 'center',
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  footerText: {
    fontSize: typography.fontSize.xs,
  },
  quietHoursContainer: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    gap: spacing.sm,
  },
  quietHoursRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  quietHoursLabel: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  quietHoursTimezone: {
    fontSize: typography.fontSize.xs,
  },
  timeDisplay: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
  },
  quietHoursActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
