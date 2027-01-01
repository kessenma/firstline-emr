import { CHART_LIST, shown } from '../../i18n/words';
import { addAnotherLabel } from '../patient-chart/clinical-lists/listWords';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useThemeColors } from '../../contexts/ThemeContext';
import { spacing, typography } from '../../utils/theme';
import { TextInputField } from '../form/TextInputField';
import { TextAreaField } from '../form/TextAreaField';
import { SingleSelectField, SelectOption } from '../form/SelectField';
import { DatePickerField } from '../form/DatePickerField';
import { PhoneInputField } from '../form/PhoneInputField';
import { RadioCardField } from '../form/RadioCardField';
import { FormFooter, FormLayout } from '../form/FormLayout';
import { useMissions } from '../../hooks/useMissions';
import { CountriesList } from '../../data/countries';
import { LanguagesList } from '../../data/languages';
import { useSpecialtyChoices } from '../../hooks/useSpecialtyChoices';
import {
  usePatientDraftViewModel,
  type AllergyAnswer,
  type MedicationAnswer,
} from '../../hooks/usePatientDraftViewModel';
import { ENTRY_MAX_LENGTH, MAX_ENTRIES } from '../../utils/patientFormListItems';
import { KIND_COPY } from '@firstline/shared/clinical';
import { ListEntriesField } from './ListEntriesField';
import { SendHorizonal, Save } from 'lucide-react-native';

/** Why Create Patient is greyed out, shown next to it. */
export const CREATE_PATIENT_NEEDS = 'First and last name are required';

// --- Isolated auto-save indicator (owns its own state to avoid re-rendering the form tree) ---
interface AutoSaveIndicatorProps {
  hasContent: boolean;
  saveDraftRef: React.MutableRefObject<() => Promise<boolean>>;
  autoSaveTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  formDeps: any;
}

const AutoSaveIndicator: React.FC<AutoSaveIndicatorProps> = React.memo(({
  hasContent,
  saveDraftRef,
  autoSaveTimerRef,
  formDeps,
}) => {
  const colors = useThemeColors();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const isInitializedRef = useRef(false);

  // Mark as initialized after initial population completes (500ms delay)
  useEffect(() => {
    isInitializedRef.current = false;
    const t = setTimeout(() => { isInitializedRef.current = true; }, 500);
    return () => clearTimeout(t);
  }, []);

  // Debounced auto-save draft as user types (2s debounce)
  useEffect(() => {
    if (!isInitializedRef.current || !hasContent) return;

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);

    autoSaveTimerRef.current = setTimeout(async () => {
      setStatus('saving');
      const [success] = await Promise.all([
        saveDraftRef.current(),
        new Promise(r => setTimeout(r, 800)), // min visible duration
      ]);
      setStatus(success ? 'saved' : 'idle');
      if (success) setTimeout(() => setStatus('idle'), 2000);
    }, 2000);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [hasContent, formDeps]); // eslint-disable-line react-hooks/exhaustive-deps

  if (status === 'idle') return null;

  return (
    <View style={styles.autoSaveRow}>
      {status === 'saving' ? (
        <>
          <Save size={14} color={colors.textSecondary} />
          <ActivityIndicator size="small" color={colors.textSecondary} />
        </>
      ) : (
        <Text style={[styles.autoSaveText, { color: colors.success }]}>Draft saved</Text>
      )}
    </View>
  );
});
AutoSaveIndicator.displayName = 'AutoSaveIndicator';

// --- Main form component ---
interface SinglePatientFormProps {
  onSuccess: () => void;
  /** Leaves the form; what was typed stays as a draft. */
  onCancel?: () => void;
  draftId?: string;
}

// The form sits in the shared FormLayout: Create Patient (and Cancel) stay in the footer above
// the keyboard instead of after ~15 fields, and what stops it (a missing name, a refusal) shows
// next to the button. The draft-saved line sits there too, so it no longer shifts the fields.
export function SinglePatientForm({ onSuccess, onCancel, draftId }: SinglePatientFormProps) {
  const colors = useThemeColors();
  const { missions } = useMissions();
  const vm = usePatientDraftViewModel();

  // Load existing draft if resuming
  useEffect(() => {
    if (draftId) {
      vm.loadDraft(draftId);
    }
  }, [draftId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-select active intake mission (only for new patients, not drafts)
  const activeIntake = missions.find((m) => m.isActiveIntake);
  useEffect(() => {
    if (activeIntake && !vm.form.missionId && !draftId) {
      vm.updateField('missionId', activeIntake.id);
      vm.updateField('hospital', activeIntake.defaultIntakeHospital || '');
    }
  }, [activeIntake]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-save refs (shared with AutoSaveIndicator)
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveDraftRef = useRef(vm.saveDraft);
  saveDraftRef.current = vm.saveDraft;
  const formDeps = useMemo(() => vm.form, [vm.form]);

  // Derive hospital options from selected mission
  const selectedMission = missions.find((m) => m.id === vm.form.missionId);
  const hospitalOptions: SelectOption[] = (
    selectedMission?.hospitals || []
  ).map((h) => {
    const name = typeof h === 'string' ? h : h.name;
    return { label: name, value: name };
  });

  const handlePublish = async () => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    const success = await vm.publishPatient();
    if (success) onSuccess();
  };

  const languageOptions: SelectOption[] = (LanguagesList as string[]).map(
    (l) => ({ label: l, value: l }),
  );
  const countryOptions: SelectOption[] = (CountriesList as string[]).map(
    (c) => ({ label: c, value: c }),
  );
  // The organization's names for patients (cached profile, org-modules D7).
  const specialtyChoices = useSpecialtyChoices('patients', [vm.form.specialty]);
  const specialtyOptions: SelectOption[] = specialtyChoices.map(
    (s) => ({ label: s, value: s }),
  );
  const missionOptions: SelectOption[] = missions
    .sort((a, b) => {
      const order: Record<string, number> = {
        active: 0,
        planned: 1,
        completed: 2,
      };
      return (order[a.status] ?? 3) - (order[b.status] ?? 3);
    })
    .map((m) => ({
      label: `${m.name} (${m.country})${m.isActiveIntake ? ' - Active Intake' : ''}`,
      value: m.id,
    }));

  const yesNoOptions = [
    { label: 'Yes', value: 'yes' },
    { label: 'No', value: 'no' },
  ];

  const error = vm.error ? (vm.error instanceof Error ? vm.error.message : String(vm.error)) : null;
  const status = (
    <View style={styles.statusColumn}>
      <AutoSaveIndicator
        hasContent={vm.hasContent}
        saveDraftRef={saveDraftRef}
        autoSaveTimerRef={autoSaveTimerRef}
        formDeps={formDeps}
      />
      {!vm.isValid ? (
        <Text style={[styles.needsText, { color: colors.textSecondary }]} testID="create-patient-needs">
          {CREATE_PATIENT_NEEDS}
        </Text>
      ) : null}
    </View>
  );

  return (
    <FormLayout
      contentContainerStyle={styles.content}
      error={error}
      testID="create-patient-form"
      footer={
        <FormFooter
          onCancel={onCancel}
          onSubmit={handlePublish}
          submitLabel="Create Patient"
          submitting={vm.publishing}
          submitDisabled={!vm.isValid}
          submitIcon={(color) => <SendHorizonal size={18} color={color} />}
          status={status}
          submitTestID="create-patient-submit"
          cancelTestID="create-patient-cancel"
        />
      }
    >

      <TextInputField
        label="First Name"
        required
        value={vm.form.firstName}
        onChangeText={(v) => vm.updateField('firstName', v)}
        placeholder="First name"
      />

      <TextInputField
        label="Last Name"
        required
        value={vm.form.lastName}
        onChangeText={(v) => vm.updateField('lastName', v)}
        placeholder="Last name"
      />

      <DatePickerField
        label="Date of Birth"
        value={vm.form.dob}
        onChange={(d) => vm.updateField('dob', d)}
        type="past"
      />

      <SingleSelectField
        label="Language"
        options={languageOptions}
        value={vm.form.language}
        onChange={(v) => vm.updateField('language', v)}
      />

      <TextAreaField
        label="Chief Complaint"
        value={vm.form.chiefComplaint}
        onChangeText={(v) => vm.updateField('chiefComplaint', v)}
        placeholder="Describe the chief complaint..."
        minHeight={80}
      />

      {/* History, allergies and medicines: each filled entry becomes one list row */}
      <Text
        style={[styles.sectionTitle, { color: colors.text }]}
        accessibilityRole="header"
      >
        History, Allergies & Medicines
      </Text>

      <ListEntriesField
        label={shown(KIND_COPY.problem.title, CHART_LIST)}
        noun={KIND_COPY.problem.noun}
        addAnotherLabel={addAnotherLabel('problem')}
        placeholder={shown(KIND_COPY.problem.textPlaceholder, CHART_LIST)}
        values={vm.form.problems}
        onChange={(next) => vm.updateField('problems', next)}
        maxLength={ENTRY_MAX_LENGTH}
        maxEntries={MAX_ENTRIES}
        testID="problem"
      />

      <ListEntriesField
        label={shown(KIND_COPY.surgery.title, CHART_LIST)}
        noun={KIND_COPY.surgery.noun}
        addAnotherLabel={addAnotherLabel('surgery')}
        placeholder={shown(KIND_COPY.surgery.textPlaceholder, CHART_LIST)}
        values={vm.form.surgeries}
        onChange={(next) => vm.updateField('surgeries', next)}
        maxLength={ENTRY_MAX_LENGTH}
        maxEntries={MAX_ENTRIES}
        testID="surgery"
        detail={{
          values: vm.form.surgeryDates ?? [],
          onChange: (next) => vm.updateField('surgeryDates', next),
          type: 'date',
          label: 'Date',
          placeholder: 'Date (YYYY-MM-DD), optional',
        }}
      />

      <ListEntriesField
        label={shown(KIND_COPY.family_history.title, CHART_LIST)}
        noun={KIND_COPY.family_history.noun}
        addAnotherLabel={addAnotherLabel('family_history')}
        placeholder={shown(KIND_COPY.family_history.textPlaceholder, CHART_LIST)}
        values={vm.form.familyHistory}
        onChange={(next) => vm.updateField('familyHistory', next)}
        maxLength={ENTRY_MAX_LENGTH}
        maxEntries={MAX_ENTRIES}
        testID="family-history"
        detail={{
          values: vm.form.familyRelations ?? [],
          onChange: (next) => vm.updateField('familyRelations', next),
          type: 'text',
          label: 'Relation',
          placeholder: 'Relation, e.g. Mother (optional)',
          maxLength: ENTRY_MAX_LENGTH,
        }}
      />

      <RadioCardField
        label="Do you have any allergies?"
        options={[
          { label: 'Yes', value: 'yes' },
          { label: 'No allergies', value: 'none' },
        ]}
        value={vm.form.allergyAnswer || null}
        onChange={(v) => vm.updateField('allergyAnswer', v as AllergyAnswer)}
        direction="horizontal"
        size="small"
      />

      {vm.form.allergyAnswer === 'yes' && (
        <ListEntriesField
          label={shown(KIND_COPY.allergy.title, CHART_LIST)}
          noun={KIND_COPY.allergy.noun}
        addAnotherLabel={addAnotherLabel('allergy')}
          placeholder={shown(KIND_COPY.allergy.textPlaceholder, CHART_LIST)}
          values={vm.form.allergies}
          onChange={(next) => vm.updateField('allergies', next)}
          maxLength={ENTRY_MAX_LENGTH}
          maxEntries={MAX_ENTRIES}
          testID="allergy"
        />
      )}

      <RadioCardField
        label="Currently taking any medications?"
        options={yesNoOptions}
        value={vm.form.medicationAnswer || null}
        onChange={(v) => vm.updateField('medicationAnswer', v as MedicationAnswer)}
        direction="horizontal"
        size="small"
      />

      {vm.form.medicationAnswer === 'yes' && (
        <ListEntriesField
          label="Current medicines"
          noun={KIND_COPY.medication.noun}
        addAnotherLabel={addAnotherLabel('medication')}
          placeholder="Medicine (name and dose)"
          values={vm.form.medications}
          onChange={(next) => vm.updateField('medications', next)}
          maxLength={ENTRY_MAX_LENGTH}
          maxEntries={MAX_ENTRIES}
          testID="medication"
        />
      )}

      <TextInputField
        label="City"
        value={vm.form.city}
        onChangeText={(v) => vm.updateField('city', v)}
        placeholder="City"
      />

      <SingleSelectField
        label="Country"
        options={countryOptions}
        value={vm.form.country}
        onChange={(v) => vm.updateField('country', v)}
        searchable
      />

      <RadioCardField
        label="Mission"
        options={missionOptions}
        value={vm.form.missionId}
        onChange={(v) => {
          vm.updateField('missionId', v);
          const mission = missions.find((m) => m.id === v);
          vm.updateField('hospital', mission?.defaultIntakeHospital || '');
        }}
        collapsedCount={4}
        size="small"
      />

      <RadioCardField
        label="Hospital"
        options={hospitalOptions}
        value={vm.form.hospital}
        onChange={(v) => vm.updateField('hospital', v)}
        collapsedCount={4}
        size="small"
        helperText={
          !vm.form.missionId
            ? 'Select a mission first'
            : hospitalOptions.length === 0
              ? 'No hospitals for this mission'
              : undefined
        }
      />

      <PhoneInputField
        label="Phone"
        countryCode={vm.form.phoneCountryCode}
        phoneNumber={vm.form.phoneNumber}
        onCountryCodeChange={(v) => vm.updateField('phoneCountryCode', v)}
        onPhoneNumberChange={(v) => vm.updateField('phoneNumber', v)}
      />

      <SingleSelectField
        label="Specialty"
        options={specialtyOptions}
        value={vm.form.specialty}
        onChange={(v) => vm.updateField('specialty', v)}
      />
    </FormLayout>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
    gap: spacing.md,
  },
  sectionTitle: {
    fontSize: typography.fontSize.base,
    fontWeight: '600',
    marginTop: spacing.sm,
  },
  statusColumn: {
    gap: 2,
  },
  needsText: {
    fontSize: typography.fontSize.sm,
    lineHeight: Math.round(typography.fontSize.sm * 1.25),
  },
  autoSaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 20,
  },
  autoSaveText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
