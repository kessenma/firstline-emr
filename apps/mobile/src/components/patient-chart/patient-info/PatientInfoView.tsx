// apps/mobile/src/components/patient-chart/patient-info/PatientInfoView.tsx
// Full patient info view with edit/save toggle, matching web PatientInfoView.
// History, allergies and medicines are list rows (clinical-lists/), not fields of this form:
// the old pmhx/pshx/famhx/allergies/currentMeds/prevMeds text is neither shown nor sent.

import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Edit3, Save, X } from 'lucide-react-native';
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
import { format } from 'date-fns';

// Countries and languages lists for dropdowns
import { CountriesList } from '../../../data/countries';
import { LanguagesList } from '../../../data/languages';
import {
  ClinicalListsProvider,
  ClinicalListsView,
  ListItemFormSheet,
} from '../clinical-lists';
import { VisitsProvider, VisitsView, VitalsFormSheet } from '../visits';
import type { MeasureEntry } from '@firstline/shared/visits';
import { useUnitSystem } from '../../../hooks/useUnitSystem';
import { MeasureEntryField } from '../../units/MeasureEntryField';
import { MeasureValue } from '../../units/MeasureValue';
import {
  TYPED_ENTRY_UNITS,
  typedMeasureEntry,
  typedMeasuresPatch,
  type TypedKind,
} from '../../../utils/typedMeasures';

interface EditableFields {
  bmi: string;
  email: string;
  country: string;
  city: string;
  language: string;
  occupation: string;
  drinkCount: string;
  smokeCount: string;
  otherDrugs: string;
  missionId: string;
  hospital: string;
}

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

  const updateField = useCallback(
    (field: keyof EditableFields, value: string) => {
      setFormValues((prev) => ({ ...prev, [field]: value }));
    },
    [],
  );

  const startEditing = useCallback(() => {
    // Populate form with current values
    setFormValues({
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
    });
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
          body: JSON.stringify({
            bmi: formValues.bmi || undefined,
            email: formValues.email || undefined,
            country: formValues.country || undefined,
            city: formValues.city || undefined,
            language: formValues.language || undefined,
            occupation: formValues.occupation || undefined,
            drinkCount: formValues.drinkCount || undefined,
            smokeCount: formValues.smokeCount || undefined,
            otherDrugs: formValues.otherDrugs || undefined,
            missionId: formValues.missionId || null,
            hospital: formValues.hospital || null,
            ...measures.patch,
          }),
        },
      );

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to update: ${errorText}`);
      }

      setIsEditing(false);
      // Refresh data from PowerSync after API update syncs back
      await fetchPatientData();
      Alert.alert('Success', 'Patient information updated.');
    } catch (error) {
      console.error('Error updating patient:', error);
      Alert.alert(
        'Error',
        error instanceof Error ? error.message : 'Failed to update patient.',
      );
    } finally {
      setIsSaving(false);
    }
  }, [patientInfo, formValues, measureEntries, fetchPatientData]);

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

  const dobDisplay = patientInfo.dob
    ? format(new Date(patientInfo.dob), 'PPP')
    : 'N/A';

  const content = (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      keyboardShouldPersistTaps="handled"
    >
      {/* Header with edit toggle */}
      <View style={styles.sectionHeader}>
        <Text
          style={[styles.sectionTitle, { color: colors.text }]}
          maxFontSizeMultiplier={titleScale('Demographics')}
          accessibilityRole="header"
        >
          Demographics
        </Text>
        {isEditing ? (
          <View style={styles.editActions}>
            <TouchableOpacity
              onPress={cancelEditing}
              style={[styles.actionButton, { borderColor: colors.border }]}
              disabled={isSaving}
            >
              <X size={18} color={colors.textSecondary} />
              <Text
                style={[styles.actionButtonText, { color: colors.textSecondary }]}
                maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
              >
                Cancel
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={saveChanges}
              style={[styles.actionButton, styles.saveButton, { backgroundColor: colors.primary, borderColor: colors.primary }]}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : (
                <>
                  <Save size={18} color={colors.textInverse} />
                  <Text style={[styles.saveButtonText, { color: colors.textInverse }]} maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}>Save</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            onPress={startEditing}
            style={[styles.actionButton, { borderColor: colors.border }]}
          >
            <Edit3 size={18} color={colors.primary} />
            <Text
              style={[styles.actionButtonText, { color: colors.primary }]}
              maxFontSizeMultiplier={CHROME_MAX_FONT_SCALE}
            >
              Edit
            </Text>
          </TouchableOpacity>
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
        <ReadOnlyField fieldName="dob" fieldLabel="Date of Birth" value={dobDisplay} />
        <ReadOnlyField
          fieldName="gender"
          fieldLabel="Gender"
          value={patientInfo.gender || 'N/A'}
        />
        <ReadOnlyField
          fieldName="phone"
          fieldLabel="Phone"
          value={`${patientInfo.phone.countryCode} ${patientInfo.phone.phoneNumber}`.trim() || 'N/A'}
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
              value={expandedDetails?.bmi || 'N/A'}
            />
            <ReadOnlyField
              fieldName="email"
              fieldLabel="Email"
              value={patientInfo.email || 'N/A'}
            />
            <ReadOnlyField
              fieldName="language"
              fieldLabel="Language"
              value={patientInfo.language || 'N/A'}
            />
            <ReadOnlyField
              fieldName="country"
              fieldLabel="Country"
              value={patientInfo.country || 'N/A'}
            />
            <ReadOnlyField
              fieldName="city"
              fieldLabel="City"
              value={patientInfo.city || 'N/A'}
            />
            <ReadOnlyField
              fieldName="mission"
              fieldLabel="Mission"
              value={patientInfo.missionName || 'N/A'}
            />
            <ReadOnlyField
              fieldName="hospital"
              fieldLabel="Hospital"
              value={patientInfo.hospital || 'N/A'}
            />
          </>
        )}
      </View>

      {showClinicalLists && <ClinicalListsView />}
      {showClinicalLists && <VisitsView />}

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
              value={expandedDetails?.occupation || 'N/A'}
            />
            <ReadOnlyField
              fieldName="drinkCount"
              fieldLabel="Alcohol Use"
              value={expandedDetails?.drinkCount || 'N/A'}
            />
            <ReadOnlyField
              fieldName="smokeCount"
              fieldLabel="Smoking Status"
              value={expandedDetails?.smokeCount || 'N/A'}
            />
            <ReadOnlyField
              fieldName="otherDrugs"
              fieldLabel="Drug Use"
              value={expandedDetails?.otherDrugs || 'N/A'}
            />
          </>
        )}
      </View>
    </ScrollView>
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
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: spacing.md,
    // The collapsed Data Preferences sheet and the tab bar cover about 140 pt at the bottom.
    paddingBottom: 160,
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
  editActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  actionButtonText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
  },
  saveButton: {},
  saveButtonText: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.semibold,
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
