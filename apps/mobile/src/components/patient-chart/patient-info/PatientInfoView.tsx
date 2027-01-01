// apps/mobile/src/components/patient-chart/patient-info/PatientInfoView.tsx
// Full patient info view with edit/save toggle, matching web PatientInfoView.
// History, allergies and medicines are list rows (clinical-lists/), not fields of this form:
// the old pmhx/pshx/famhx/allergies/currentMeds/prevMeds text is neither shown nor sent.

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Alert,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Edit3, Save } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FormFooter, FormLayout } from '../../form/FormLayout';
import { useInsideBottomSheet } from '../../BottomSheet';
import { useSheetMinimized } from '../../../hooks/useBottomChrome';
import { chartBottomBarHeight, minimizedSheetHeight } from '../../../utils/tabBarLayout';
import { usePatientChart } from '../PatientChartContext';
import { useMissions } from '../../../hooks/useMissions';
import { TextInputField } from '../../form/TextInputField';
import { SingleSelectField, type SelectOption } from '../../form/SelectField';
import ReadOnlyField from '../../form/ReadOnlyField';
import { useThemeColors } from '../../../contexts/ThemeContext';
import { spacing, borderRadius, typography } from '../../../utils/theme';
import { TokenStorage } from '../../../services/TokenStorage';
import { CHROME_MAX_FONT_SCALE, wordFitFontScale } from '../../../utils/textScale';
import { getApiUrl } from '../../../config';
import { patientInfoPatchBody, type PatientInfoForm } from '../../../utils/patientInfoPatch';
import { dobDisplay } from '../../../utils/dobDisplay';
import { t } from '@firstline/shared/i18n';
import { shown } from '../../../i18n/words';

// Countries and languages lists for dropdowns
import { CountriesList } from '../../../data/countries';
import { LanguagesList } from '../../../data/languages';
import {
  ClinicalListsProvider,
  ClinicalListsView,
  ListItemFormSheet,
} from '../clinical-lists';
import { VisitsProvider, VisitsView, VitalsFormSheet } from '../visits';
import { PatientCasesBlock } from '../cases/PatientCasesBlock';
import type { MeasureEntry } from '@firstline/shared/visits';
import { useUnitSystem } from '../../../hooks/useUnitSystem';
import { MeasureEntryField } from '../../units/MeasureEntryField';
import { MeasureValue } from '../../units/MeasureValue';
import { EmergencyManualEntry } from '../anesthesia/EmergencyManualEntry';
import { ANESTHESIA_RECORD_MODULE, SURGERY_MODULE, useModule } from '../../../hooks/useModule';
import {
  TYPED_ENTRY_UNITS,
  typedMeasureEntry,
  typedMeasuresPatch,
  type TypedKind,
} from '../../../utils/typedMeasures';
import { errorForLog, serverAnswerError } from '../../../utils/logSafe';
import { Button } from '../../ui/Button';
import { useChartScrollHandlers } from '../chart-header/chartScroll';

type EditableFields = PatientInfoForm;

interface PatientInfoViewProps {
  /**
   * Show the "History, Allergies & Medicines" block. Off where this view already sits inside a
   * bottom sheet (the dashboard drill-down): the block's add/edit sheet can't open inside
   * another sheet, and the dashboard has its own card for the lists.
   */
  showClinicalLists?: boolean;
}

export const PatientInfoView: React.FC<PatientInfoViewProps> = ({ showClinicalLists = true }) => {
  const colors = useThemeColors();
  // The chart's entries of the two modules (org-modules seam): the Cases block is surgery's,
  // the Emergency Manual row the anesthesia record's.
  const surgeryOn = useModule(SURGERY_MODULE);
  const anesthesiaOn = useModule(ANESTHESIA_RECORD_MODULE);
  const chartScroll = useChartScrollHandlers();
  // Section headings wrap between words, never mid-word (Q69): the text size stops where the
  // longest word still fits the line. The header row wraps, so Edit moves below the heading
  // instead of off screen.
  const { width: windowWidth } = useWindowDimensions();
  const titleScale = (title: string) =>
    wordFitFontScale(title, typography.fontSize.lg, windowWidth - 2 * (spacing.md + spacing.xs));
  const {
    patientInfo,
    patientViewModel,
    loadingPatientInfo,
    fetchPatientData,
  } = usePatientChart();
  const { missions } = useMissions();
  // In the chart the view already ends above the chart's bottom bar; only a minimized sheet's
  // pill reaches higher. In the dashboard sheet the form layout follows the sheet itself.
  const insets = useSafeAreaInsets();
  const inSheet = useInsideBottomSheet();
  const sheetMinimized = useSheetMinimized();
  const chartInset = sheetMinimized
    ? Math.max(0, minimizedSheetHeight(insets.bottom) - chartBottomBarHeight(insets.bottom))
    : 0;

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // Typed height and weight (Q74): shown in the viewer's units, edited with a unit toggle.
  const { unitSystem } = useUnitSystem();
  const [measureEntries, setMeasureEntries] = useState<Record<TypedKind, MeasureEntry>>({
    height: { unit: 'cm', value: '' },
    weight: { unit: 'kg', value: '' },
  });

  const expandedDetails = patientViewModel?.getExpandedDetails();

  // Editable form state
  const [formValues, setFormValues] = useState<EditableFields>({
    bmi: '',
    email: '',
    country: '',
    city: '',
    language: '',
    occupation: '',
    drinkCount: '',
    smokeCount: '',
    otherDrugs: '',
    missionId: '',
    hospital: '',
  });
  // The values the form started from: Save sends only what differs from them (ST-12)
  const [startValues, setStartValues] = useState<EditableFields | null>(null);

  const updateField = useCallback(
    (field: keyof EditableFields, value: string) => {
      setFormValues((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  const startEditing = useCallback(() => {
    // Populate form with current values; the same copy is what Save compares against
    const start: EditableFields = {
      bmi: expandedDetails?.bmi || '',
      email: patientInfo?.email || '',
      country: patientInfo?.country || '',
      city: patientInfo?.city || '',
      language: patientInfo?.language || '',
      occupation: expandedDetails?.occupation || '',
      drinkCount: expandedDetails?.drinkCount || '',
      smokeCount: expandedDetails?.smokeCount || '',
      otherDrugs: expandedDetails?.otherDrugs || '',
      missionId: patientInfo?.missionId || '',
      hospital: patientInfo?.hospital || '',
    };
    setStartValues(start);
    setFormValues(start);
    setMeasureEntries({
      height: typedMeasureEntry('height', patientInfo?.heightValue, patientInfo?.heightUnit, unitSystem),
      weight: typedMeasureEntry('weight', patientInfo?.weightValue, patientInfo?.weightUnit, unitSystem),
    });
    setIsEditing(true);
  }, [patientInfo, expandedDetails, unitSystem]);

  const cancelEditing = useCallback(() => {
    setIsEditing(false);
  }, []);

  const saveChanges = useCallback(async () => {
    if (!patientInfo?.patientID) return;

    // Only a changed height or weight is sent, value and unit together.
    const measures = typedMeasuresPatch(
      {
        heightValue: patientInfo.heightValue,
        heightUnit: patientInfo.heightUnit,
        weightValue: patientInfo.weightValue,
        weightUnit: patientInfo.weightUnit,
      },
      measureEntries,
    );
    if (!measures.ok) {
      Alert.alert('Check the form', measures.error);
      return;
    }

    // Only the fields the person changed (ST-12): a colleague's edit made while this form was
    // open stays. Only a changed height or weight is sent too, value and unit together.
    const body = { ...patientInfoPatchBody(startValues ?? formValues, formValues), ...measures.patch };
    if (Object.keys(body).length === 0) {
      setIsEditing(false);
      return;
    }
    // Field names only, never values
    console.log(`[PatientInfo] Saving: ${Object.keys(body).join(', ')}`);

    setIsSaving(true);
    try {
      const token = TokenStorage.getAuthToken();
      if (!token) throw new Error('No authentication token');

      const response = await fetch(
        getApiUrl(`/patient/${patientInfo.patientID}`),
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw serverAnswerError(`Failed to update: ${errorText}`, response.status);
      }

      setIsEditing(false);
      // Refresh data from PowerSync after API update syncs back
      await fetchPatientData();
      Alert.alert('Success', 'Patient information updated.');
    } catch (error) {
      console.error('Error updating patient:', errorForLog(error));
      Alert.alert(
        'Error',
        error instanceof Error ? error.message : 'Failed to update patient.',
      );
    } finally {
      setIsSaving(false);
    }
  }, [patientInfo, formValues, startValues, measureEntries, fetchPatientData]);

  // Build mission options for dropdown
  const missionOptions: SelectOption[] = missions.map((m) => ({
    value: m.id,
    label: `${m.name} (${m.country})`,
  }));

  // Hospital options from the patient's mission
  const patientMission = missions.find((m) => m.id === (formValues.missionId || patientInfo?.missionId));
  const hospitalOptions: SelectOption[] = (patientMission?.hospitals || []).map(
    (h: any) => {
      const name = typeof h === 'string' ? h : h.name;
      return { value: name, label: name };
    },
  );

  // Country options
  const countryOptions: SelectOption[] = (CountriesList || []).map(
    (c: string) => ({
      value: c,
      label: c,
    }),
  );

  // Language options
  const languageOptions: SelectOption[] = (LanguagesList || []).map(
    (l: string) => ({
      value: l,
      label: l,
    }),
  );

  if (loadingPatientInfo && !patientInfo) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
          Loading patient info...
        </Text>
      </View>
    );
  }

  if (!patientInfo) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
          No patient information available
        </Text>
      </View>
    );
  }

  const dobDisplayText = dobDisplay(patientInfo.dob);

  // Save / Cancel sit in the shared form footer while editing (UI-4): weight and height are near
  // the end of this long view, and Save used to be back at the top.
  const content = (
    <FormLayout
      contentContainerStyle={styles.contentContainer}
      bottomInset={inSheet ? undefined : chartInset}
      scrollProps={chartScroll}
      testID="patient-info-scroll"
      footer={
        isEditing ? (
          <FormFooter
            onCancel={cancelEditing}
            onSubmit={() => void saveChanges()}
            submitting={isSaving}
            submitIcon={(color) => <Save size={18} color={color} />}
            cancelTestID="patient-info-cancel"
            submitTestID="patient-info-save"
          />
        ) : undefined
      }
    >
      {/* Stanford's Emergency Manual (plan D19): one row at the top of what scrolls here, so it
          leaves the screen with the page (Kyle, board Q42). It draws nothing unless the
          organization has the anesthesia record switched on, and it charts nothing. */}
      {anesthesiaOn ? (
        <EmergencyManualEntry style={styles.emergencyManual} testID="patient-info-emergency-manual" />
      ) : null}

      {/* Header with edit toggle */}
      <View style={styles.sectionHeader}>
        <Text
          style={[styles.sectionTitle, { color: colors.text }]}
          maxFontSizeMultiplier={titleScale('Demographics')}
          accessibilityRole="header"
        >
          Demographics
        </Text>
        {isEditing ? null : (
          <Button
            variant="outline"
            leftIcon={Edit3}
            onPress={startEditing}
            maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
            testID="patient-info-edit"
          >
            Edit
          </Button>
        )}
      </View>

      {/* Demographics Section */}
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <ReadOnlyField
          fieldName="name"
          fieldLabel="Name"
          value={patientInfo.patientName}
        />
        <ReadOnlyField fieldName="dob" fieldLabel="Date of Birth" value={dobDisplayText} />
        <ReadOnlyField
          fieldName="gender"
          fieldLabel="Gender"
          value={patientInfo.gender ? shown(patientInfo.gender) : t('N/A')}
        />
        <ReadOnlyField
          fieldName="phone"
          fieldLabel="Phone"
          value={`${patientInfo.phone.countryCode} ${patientInfo.phone.phoneNumber}`.trim() || t('N/A')}
        />

        {isEditing ? (
          <>
            {(['height', 'weight'] as const).map((kind) => (
              <View key={kind} style={styles.fieldSpacing}>
                <Text style={[styles.measureLabel, { color: colors.text }]}>
                  {kind === 'height' ? 'Height' : 'Weight'}
                </Text>
                <MeasureEntryField
                  label={kind === 'height' ? 'Height' : 'Weight'}
                  kind={kind}
                  units={TYPED_ENTRY_UNITS[kind]}
                  entry={measureEntries[kind]}
                  onChange={(next) => setMeasureEntries((m) => ({ ...m, [kind]: next }))}
                  testID={`patient-${kind}`}
                />
              </View>
            ))}
            <TextInputField
              label="BMI"
              value={formValues.bmi}
              onChangeText={(v) => updateField('bmi', v)}
              containerStyle={styles.fieldSpacing}
            />
            <TextInputField
              label="Email"
              value={formValues.email}
              onChangeText={(v) => updateField('email', v)}
              keyboardType="email-address"
              autoCapitalize="none"
              containerStyle={styles.fieldSpacing}
            />
            <SingleSelectField
              label="Language"
              options={languageOptions}
              value={formValues.language}
              onChange={(v) => updateField('language', v)}
              searchable
              containerStyle={styles.fieldSpacing}
            />
            <SingleSelectField
              label="Country"
              options={countryOptions}
              value={formValues.country}
              onChange={(v) => updateField('country', v)}
              searchable
              containerStyle={styles.fieldSpacing}
            />
            <TextInputField
              label="City"
              value={formValues.city}
              onChangeText={(v) => updateField('city', v)}
              containerStyle={styles.fieldSpacing}
            />
            <SingleSelectField
              label="Mission"
              options={missionOptions}
              value={formValues.missionId}
              onChange={(v) => updateField('missionId', v)}
              placeholder="Select a mission"
              containerStyle={styles.fieldSpacing}
            />
            {hospitalOptions.length > 0 && (
              <SingleSelectField
                label="Hospital"
                options={hospitalOptions}
                value={formValues.hospital}
                onChange={(v) => updateField('hospital', v)}
                placeholder="Select a hospital"
                containerStyle={styles.fieldSpacing}
              />
            )}
          </>
        ) : (
          <>
            <ReadOnlyField
              fieldName="height"
              fieldLabel="Height"
              value="N/A"
              valueNode={
                patientInfo.heightValue != null ? (
                  <MeasureValue
                    value={patientInfo.heightValue}
                    unit={patientInfo.heightUnit}
                    system={unitSystem}
                    style={[styles.measureValue, { color: colors.text }]}
                    testID="patient-height-value"
                  />
                ) : undefined
              }
            />
            <ReadOnlyField
              fieldName="weight"
              fieldLabel="Weight"
              value="N/A"
              valueNode={
                patientInfo.weightValue != null ? (
                  <MeasureValue
                    value={patientInfo.weightValue}
                    unit={patientInfo.weightUnit}
                    system={unitSystem}
                    style={[styles.measureValue, { color: colors.text }]}
                    testID="patient-weight-value"
                  />
                ) : undefined
              }
            />
            <ReadOnlyField
              fieldName="bmi"
              fieldLabel="BMI"
              value={expandedDetails?.bmi || t('N/A')}
            />
            <ReadOnlyField
              fieldName="email"
              fieldLabel="Email"
              value={patientInfo.email || t('N/A')}
            />
            <ReadOnlyField
              fieldName="language"
              fieldLabel="Language"
              value={patientInfo.language || t('N/A')}
            />
            <ReadOnlyField
              fieldName="country"
              fieldLabel="Country"
              value={patientInfo.country || t('N/A')}
            />
            <ReadOnlyField
              fieldName="city"
              fieldLabel="City"
              value={patientInfo.city || t('N/A')}
            />
            <ReadOnlyField
              fieldName="mission"
              fieldLabel="Mission"
              value={patientInfo.missionName || t('N/A')}
            />
            <ReadOnlyField
              fieldName="hospital"
              fieldLabel="Hospital"
              value={patientInfo.hospital || t('N/A')}
            />
          </>
        )}
      </View>

      {showClinicalLists && <ClinicalListsView />}
      {showClinicalLists && <VisitsView />}
      {showClinicalLists && surgeryOn && patientInfo?.id ? (
        <PatientCasesBlock patientId={String(patientInfo.id)} missionId={patientInfo.missionId || null} />
      ) : null}

      {/* Social history: what stays text on the patient row, edited with the form above */}
      <View style={styles.sectionHeader}>
        <Text
          style={[styles.sectionTitle, { color: colors.text }]}
          maxFontSizeMultiplier={titleScale('Social history')}
          accessibilityRole="header"
        >
          Social history
        </Text>
      </View>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        {isEditing ? (
          <>
            <TextInputField
              label="Job/Occupation"
              value={formValues.occupation}
              onChangeText={(v) => updateField('occupation', v)}
              containerStyle={styles.fieldSpacing}
            />
            <TextInputField
              label="Alcohol Use"
              value={formValues.drinkCount}
              onChangeText={(v) => updateField('drinkCount', v)}
              containerStyle={styles.fieldSpacing}
            />
            <TextInputField
              label="Smoking Status"
              value={formValues.smokeCount}
              onChangeText={(v) => updateField('smokeCount', v)}
              containerStyle={styles.fieldSpacing}
            />
            <TextInputField
              label="Drug Use"
              value={formValues.otherDrugs}
              onChangeText={(v) => updateField('otherDrugs', v)}
              containerStyle={styles.fieldSpacing}
            />
          </>
        ) : (
          <>
            <ReadOnlyField
              fieldName="occupation"
              fieldLabel="Job/Occupation"
              value={expandedDetails?.occupation || t('N/A')}
            />
            <ReadOnlyField
              fieldName="drinkCount"
              fieldLabel="Alcohol Use"
              value={expandedDetails?.drinkCount || t('N/A')}
            />
            <ReadOnlyField
              fieldName="smokeCount"
              fieldLabel="Smoking Status"
              value={expandedDetails?.smokeCount || t('N/A')}
            />
            <ReadOnlyField
              fieldName="otherDrugs"
              fieldLabel="Drug Use"
              value={expandedDetails?.otherDrugs || t('N/A')}
            />
          </>
        )}
      </View>
    </FormLayout>
  );

  // The add/edit sheet is a sibling of the block (it renders through a Portal); both read the
  // same view model from the provider.
  return showClinicalLists ? (
    <ClinicalListsProvider>
      <VisitsProvider>
        {content}
        <ListItemFormSheet />
        <VitalsFormSheet />
      </VisitsProvider>
    </ClinicalListsProvider>
  ) : (
    content
  );
};

const styles = StyleSheet.create({
  contentContainer: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  loadingText: {
    marginTop: spacing.md,
    fontSize: typography.fontSize.md,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  emptyText: {
    fontSize: typography.fontSize.md,
    fontStyle: 'italic',
  },
  // One row, at the left; the heading under it brings its own space above.
  emergencyManual: {
    alignSelf: 'flex-start',
    marginVertical: 0,
    marginRight: 0,
  },
  sectionHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  sectionTitle: {
    flexShrink: 1,
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
  },
  card: {
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    padding: spacing.md,
  },
  fieldSpacing: {
    marginTop: spacing.sm,
  },
  measureLabel: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
    marginBottom: spacing.xs,
  },
  measureValue: {
    fontSize: typography.fontSize.sm,
  },
});
