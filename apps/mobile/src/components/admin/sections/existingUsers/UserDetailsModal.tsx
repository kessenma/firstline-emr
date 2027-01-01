// apps/mobile/src/components/admin/sections/existingUsers/UserDetailsModal.tsx
// Admin → Existing Users → a person: one sheet with pages instead of the web's wide table and
// dialogs (plan D13). The first page shows the person and the actions; edit, the long lists,
// a mission, ending sessions and the license each open as a page of the same sheet, with a
// back arrow. Data and calls: viewModels/admin/useExistingUserDetailsViewModel.ts.

import React, { useEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { ChevronLeft, X } from 'lucide-react-native';
import { CountriesList, DoctorSpecialties } from '@firstline/shared/constants';
import { KNOWN_LANGUAGE_NAMES } from '@firstline/shared/constants/knownLanguages';
import { languagePickerOptions, levelsForLanguages } from '../../../../utils/knownLanguages';
import { specialtyChoices } from '@firstline/shared/org';
import { useOfferedSpecialtyNames } from '../../../../hooks/useSpecialtyChoices';
import { MAX_DOCTOR_SPECIALTIES } from '@firstline/shared/user';
import { useKeyboardOverlap } from '../../../form/keyboard';
import { useThemeColors } from '../../../../contexts/ThemeContext';
import { borderRadius, shadows, spacing } from '../../../../utils/theme';
import { typeStyles } from '../../../../theme/typography';
import { Button } from '../../../ui/Button';
import { FullScreenMediaViewer } from '../../../ui/FullScreenMediaViewer';
import type { ExistingUserSummary } from '../../../../types/admin';
import type { AdminUserForm } from '../../../../utils/adminUserEdit';
import { failedActionAlert } from '../../../../utils/demoBlocked';
import {
  END_SESSIONS_DONE,
  type SessionKindChoice,
} from '../../../../utils/admin/existingUserActions';
import { licenseViewerItems } from '../../../../utils/admin/medicalLicenseAnswer';
import { useExistingUserDetailsViewModel } from '../../../../viewModels/admin/useExistingUserDetailsViewModel';
import { OptionPickerPage } from './OptionPickerPage';
import { AssignMissionPage, EndSessionsPage, LicensesPage } from './UserActionPages';
import { UserEditPage, type PickerField } from './UserEditPage';
import { UserSummaryPage } from './UserSummaryPage';

interface UserDetailsModalProps {
  visible: boolean;
  user: ExistingUserSummary;
  onClose: () => void;
}

type Page =
  | { kind: 'summary' }
  | { kind: 'edit' }
  | { kind: 'pick'; field: PickerField }
  | { kind: 'mission' }
  | { kind: 'sessions' }
  | { kind: 'licenses' };

const PICKERS: Record<PickerField, { title: string; options: readonly string[]; max?: number; search: string }> = {
  doctorSpecialty: {
    title: 'Specialties',
    // Replaced by the organization's names when the page opens (offeredSpecialties).
    options: DoctorSpecialties,
    max: MAX_DOCTOR_SPECIALTIES,
    search: 'Search specialties',
  },
  // The listed languages (German and Dari included); held values that aren't listed are added
  // when the page opens, so they stay ticked.
  languages: { title: 'Languages', options: KNOWN_LANGUAGE_NAMES, search: 'Search languages' },
  countries: { title: 'Countries', options: CountriesList, search: 'Search countries' },
};

function pageTitle(page: Page): string {
  switch (page.kind) {
    case 'summary':
      return 'User Details';
    case 'edit':
      return 'Edit profile';
    case 'pick':
      return PICKERS[page.field].title;
    case 'mission':
      return 'Add to a mission';
    case 'sessions':
      return 'End sessions';
    case 'licenses':
      return 'Medical license';
  }
}

export const UserDetailsModal: React.FC<UserDetailsModalProps> = ({ visible, user, onClose }) => {
  const colors = useThemeColors();
  // The organization's specialty names for people (cached profile, org-modules D7).
  const offeredSpecialties = useOfferedSpecialtyNames('people');
  // The sheet sits on the keyboard while it is up, above the home indicator / navigation bar
  // while it is down, so its footer (Save) stays in reach (UI-14).
  const insets = useSafeAreaInsets();
  const overlayRef = useRef<View>(null);
  const { shown: keyboardShown, overlap, place } = useKeyboardOverlap(overlayRef);

  const details = useExistingUserDetailsViewModel(visible ? user.id : null);
  const [page, setPage] = useState<Page>({ kind: 'summary' });
  const [form, setForm] = useState<AdminUserForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [sessionsBusy, setSessionsBusy] = useState<SessionKindChoice | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  // Another person, or the sheet opened again: back to the first page.
  useEffect(() => {
    setPage({ kind: 'summary' });
    setForm(null);
    setSaveError(null);
    setViewerIndex(null);
  }, [user.id, visible]);

  const name = `${user.firstName} ${user.lastName}`.trim();
  const loaded = details.profile.status === 'ready' ? details.profile.value : null;

  const openEdit = () => {
    if (!loaded) return;
    setForm({
      firstName: loaded.firstName,
      lastName: loaded.lastName,
      accountType: loaded.accountType,
      doctorSpecialty: loaded.doctorSpecialty,
      languages: loaded.languages,
      languageLevels: loaded.languageLevels ?? null,
      countries: loaded.countries,
      gender: loaded.gender,
      dob: loaded.dob,
    });
    setSaveError(null);
    setPage({ kind: 'edit' });
  };

  const openMission = () => {
    setPage({ kind: 'mission' });
    if (details.missions.status !== 'ready') void details.loadMissions();
  };

  const openLicenses = () => {
    setPage({ kind: 'licenses' });
    void details.loadLicenses();
  };

  const back = () => {
    if (page.kind === 'pick') setPage({ kind: 'edit' });
    else setPage({ kind: 'summary' });
  };

  const handleSave = async () => {
    if (!form) return;
    setSaving(true);
    setSaveError(null);
    const result = await details.save(form);
    setSaving(false);
    if (!result.ok) {
      setSaveError(result.message);
      return;
    }
    setPage({ kind: 'summary' });
    if (result.changed) Alert.alert('Saved', 'The change shows in the list once it has synced.');
  };

  const handleEndSessions = async (kind: SessionKindChoice) => {
    setSessionsBusy(kind);
    try {
      await details.endSessions(kind);
      setPage({ kind: 'summary' });
      Alert.alert(END_SESSIONS_DONE[kind].title, END_SESSIONS_DONE[kind].message);
    } catch (err) {
      Alert.alert(...failedActionAlert(err, err instanceof Error ? err.message : 'Could not sign this user out.'));
    } finally {
      setSessionsBusy(null);
    }
  };

  const handleAssign = async (missionId: string) => {
    setAssigning(true);
    try {
      await details.assignMission(missionId);
      setPage({ kind: 'summary' });
      Alert.alert('Mission assigned', `${name || 'This person'} is now a member of the mission.`);
    } catch (err) {
      Alert.alert(...failedActionAlert(err, err instanceof Error ? err.message : 'Failed to assign mission.'));
    } finally {
      setAssigning(false);
    }
  };

  const viewerItems =
    details.licenses.status === 'ready' ? licenseViewerItems(details.licenses.value, name) : [];

  const renderBody = () => {
    switch (page.kind) {
      case 'pick': {
        const picker = PICKERS[page.field];
        // Specialties: the organization's names, plus the ones this person holds now.
        const options =
          page.field === 'doctorSpecialty'
            ? specialtyChoices(offeredSpecialties, form?.doctorSpecialty ?? [])
            : page.field === 'languages'
              ? languagePickerOptions(form?.languages ?? []).map((o) => o.value)
              : picker.options;
        return (
          <OptionPickerPage
            options={options}
            selected={form?.[page.field] ?? []}
            onChange={(next) =>
              form &&
              setForm({
                ...form,
                [page.field]: next,
                // An unticked language takes its level with it.
                ...(page.field === 'languages' && {
                  languageLevels: levelsForLanguages(form.languageLevels, next),
                }),
              })
            }
            max={picker.max}
            searchPlaceholder={picker.search}
            testID={`picker-${page.field}`}
          />
        );
      }
      case 'edit':
        return form ? (
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <UserEditPage
              form={form}
              email={user.email}
              onChange={setForm}
              onOpenPicker={(field) => setPage({ kind: 'pick', field })}
              error={saveError}
            />
          </ScrollView>
        ) : null;
      case 'mission':
        return (
          <ScrollView>
            <AssignMissionPage
              name={name}
              missions={details.missions}
              onRetry={details.loadMissions}
              busy={assigning}
              onAssign={handleAssign}
            />
          </ScrollView>
        );
      case 'sessions':
        return (
          <ScrollView>
            <EndSessionsPage
              name={name}
              busy={sessionsBusy}
              onChoose={handleEndSessions}
              onCancel={() => setPage({ kind: 'summary' })}
            />
          </ScrollView>
        );
      case 'licenses':
        return (
          <ScrollView>
            <LicensesPage licenses={details.licenses} onRetry={details.loadLicenses} onOpen={setViewerIndex} />
          </ScrollView>
        );
      default:
        return (
          <ScrollView keyboardShouldPersistTaps="handled">
            <UserSummaryPage
              user={user}
              details={details}
              onEdit={openEdit}
              onAssignMission={openMission}
              onEndSessions={() => setPage({ kind: 'sessions' })}
              onLicenses={openLicenses}
            />
          </ScrollView>
        );
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={page.kind === 'summary' ? onClose : back}>
      <View
        ref={overlayRef}
        style={[styles.overlay, { paddingBottom: keyboardShown ? overlap : 0 }]}
        onLayout={place}
        collapsable={false}
      >
        <TouchableWithoutFeedback onPress={onClose} accessibilityLabel="Close">
          <View style={styles.backdrop} />
        </TouchableWithoutFeedback>
        {/* The sheet runs to the bottom edge; its own padding keeps the content above the home bar. */}
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, paddingBottom: keyboardShown ? 0 : insets.bottom },
            shadows.xl,
          ]}
          testID="user-details-sheet"
        >
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            {page.kind !== 'summary' ? (
              <Button
                variant="ghost"
                size="icon-sm"
                icon={ChevronLeft}
                accessibilityLabel="Back"
                onPress={back}
                testID="user-sheet-back"
              />
            ) : (
              <View style={styles.headerSide} />
            )}
            <Text style={[typeStyles.cardTitle, styles.title, { color: colors.text }]} numberOfLines={1}>
              {pageTitle(page)}
            </Text>
            <Button
              variant="ghost"
              size="icon-sm"
              icon={X}
              accessibilityLabel="Close"
              onPress={onClose}
              testID="user-sheet-close"
            />
          </View>

          <View style={styles.body}>{renderBody()}</View>

          {page.kind === 'edit' && (
            <View style={[styles.footer, { borderTopColor: colors.border }]}>
              <View style={styles.footerCell}>
                <Button variant="secondary" onPress={back} disabled={saving}>
                  Cancel
                </Button>
              </View>
              <View style={styles.footerCell}>
                <Button onPress={handleSave} loading={saving} testID="user-edit-save">
                  {saving ? 'Saving...' : 'Save changes'}
                </Button>
              </View>
            </View>
          )}
          {page.kind === 'pick' && (
            <View style={[styles.footer, { borderTopColor: colors.border }]}>
              <View style={styles.footerCell}>
                <Button onPress={back} testID="picker-done">
                  Done
                </Button>
              </View>
            </View>
          )}
        </View>

        <FullScreenMediaViewer
          visible={viewerIndex !== null && viewerItems.length > 0}
          items={viewerItems}
          initialIndex={viewerIndex ?? 0}
          onClose={() => setViewerIndex(null)}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    height: '90%',
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
  },
  headerSide: {
    width: 36,
  },
  title: {
    flex: 1,
    textAlign: 'center',
  },
  body: {
    flex: 1,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.base,
    borderTopWidth: 1,
  },
  footerCell: {
    flex: 1,
  },
});
