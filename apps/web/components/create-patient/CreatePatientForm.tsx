"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useForm, FormProvider, Controller } from "react-hook-form";
import { Plus, SendHorizonal, Save, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { TextFormField } from "@/components/ui/TextFormField";
import { SelectFormField } from "@/components/form/SelectFormField";
import { DatePickerFormField } from "@/components/form/DatePickerFormField";
import { PhoneFormField } from "@/components/form/PhoneFormField";
import { RadioCard } from "@/components/ui/radio-card";
import { useMissions } from "@/hooks/useMissions";
import { useOfferedSpecialtyNames } from "@/hooks/useOfferedSpecialties";
import { specialtyChoices } from "@firstline/shared/org";
import { CountriesList } from "@/data/countries.enum";
import { GENDER_VALUES } from "@firstline/shared/patient";
import { ENTRY_MAX_LENGTH, MAX_ENTRIES, formListsDateError, hasListContent } from "@firstline/shared/clinical";
import { addAnotherLabel, shown, shownKindCopy } from "@/lib/i18n/labels";
import { ListEntriesInput } from "./ListEntriesInput";
import {
  draftListPayload,
  draftRowToFormLists,
  fieldsToFormLists,
  formListItems,
  formListsToFields,
  type AllergyAnswer,
  type CreatePatientListFields,
} from "./listItemPayload";
import { draftToFormValues } from "@/lib/patients/draftForm";
import { defaultStatusFor } from "@firstline/shared/patient";
import { usePatientStatusSet } from "@/hooks/usePatientStatusSet";


const LANGUAGE_OPTIONS = ["English", "Arabic", "Farsi", "Pashto"];

interface CreatePatientFormValues {
  firstName: string;
  lastName: string;
  dob: string;
  /** One of the patient_gender values; required (Q90). Empty until chosen. */
  gender: string;
  language: string;
  chiefComplaint: string;
  // History, medicines and allergies are lists, one entry per item. They are sent as list
  // rows when the patient is created; drafts keep them as text (one per line).
  problemItems: string[];
  surgeryItems: string[];
  /** Optional date per surgery (same index as surgeryItems), YYYY-MM-DD. */
  surgeryDates: string[];
  familyHistoryItems: string[];
  /** Optional relation per family history entry (same index). */
  familyRelations: string[];
  medicationAnswer: "" | "yes" | "no";
  medicationItems: string[];
  allergyAnswer: AllergyAnswer;
  allergyItems: string[];
  city: string;
  phone: {
    countryCode: string;
    phoneNumber: string;
  };
  country: string;
  specialty: string;
  status: string;
  missionId: string;
  hospital: string;
}

/**
 * The three history lists, in the chart's order (same copy as the phone form). Surgeries take
 * an optional date and family history an optional relation, as the chart's editor does (Q68).
 */
const HISTORY_LISTS = [
  { field: "problemItems", kind: "problem", testName: "problem", detail: null },
  {
    field: "surgeryItems",
    kind: "surgery",
    testName: "surgery",
    detail: { field: "surgeryDates", type: "date", label: "Date (optional)", placeholder: undefined },
  },
  {
    field: "familyHistoryItems",
    kind: "family_history",
    testName: "family-history",
    detail: { field: "familyRelations", type: "text", label: "Relation (optional)", placeholder: "Relation, e.g. Mother" },
  },
] as const;

/** Splits the form's values into the list fields (as shared FormLists) and everything else. */
function splitListFields(data: CreatePatientFormValues) {
  const {
    problemItems,
    surgeryItems,
    surgeryDates,
    familyHistoryItems,
    familyRelations,
    medicationAnswer,
    medicationItems,
    allergyAnswer,
    allergyItems,
    ...rest
  } = data;
  const listFields: CreatePatientListFields = {
    problemItems,
    surgeryItems,
    surgeryDates,
    familyHistoryItems,
    familyRelations,
    medicationAnswer,
    medicationItems,
    allergyAnswer,
    allergyItems,
  };
  return { rest, lists: fieldsToFormLists(listFields) };
}

interface CreatePatientFormProps {
  draftId?: string | null;
}

export function CreatePatientForm({ draftId }: CreatePatientFormProps) {
  const router = useRouter();
  const { data: session } = useSession();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(draftId || null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isInitializedRef = useRef(false);
  const { missions } = useMissions();
  const statusSet = usePatientStatusSet();

  // The organization's specialties for patients (org-modules D7).
  const specialtyOptions = useOfferedSpecialtyNames("patients");

  const form = useForm<CreatePatientFormValues>({
    defaultValues: {
      firstName: "",
      lastName: "",
      dob: "",
      gender: "",
      language: "English",
      chiefComplaint: "",
      problemItems: [],
      surgeryItems: [],
      surgeryDates: [],
      familyHistoryItems: [],
      familyRelations: [],
      medicationAnswer: "",
      medicationItems: [],
      allergyAnswer: "",
      allergyItems: [],
      city: "",
      phone: {
        countryCode: "+972",
        phoneNumber: "",
      },
      country: "",
      specialty: specialtyOptions[0],
      // The start of the organization's status set (org-modules D5); the server decides again.
      status: defaultStatusFor(statusSet),
      missionId: "",
      hospital: "",
    },
  });

  const firstName = form.watch("firstName");
  const lastName = form.watch("lastName");
  const isValid = !!(firstName?.trim() && lastName?.trim());

  // Load existing draft if resuming
  useEffect(() => {
    if (!draftId) return;
    (async () => {
      try {
        const res = await fetch(`/api/patient/drafts/${draftId}`);
        if (!res.ok) return;
        const { data: draft } = await res.json();
        if (!draft) return;

        const lists = formListsToFields(draftRowToFormLists(draft));
        // Calendar-date DOB and phone shapes from the shared draft reader; the lists come from
        // the draft's list text (the form has no currentMeds/allergies text fields).
        const { currentMeds: _meds, allergies: _allergies, ...values } = draftToFormValues(
          draft,
          specialtyOptions[0],
        );
        form.reset({
          ...values,
          gender: (GENDER_VALUES as readonly string[]).includes(draft.gender) ? draft.gender : "",
          ...lists,
        });

        setEditingDraftId(draftId);
      } catch (err) {
        console.error("Failed to load draft:", err);
      }
    })();
  }, [draftId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-select active intake mission once missions load
  const activeIntake = missions.find(m => m.isActiveIntake);
  useEffect(() => {
    if (activeIntake && !form.getValues("missionId") && !draftId) {
      form.setValue("missionId", activeIntake.id);
      if (activeIntake.defaultIntakeHospital) {
        form.setValue("hospital", activeIntake.defaultIntakeHospital);
      }
    }
  }, [activeIntake, form, draftId]);

  // Derive hospital options from selected mission
  const selectedMissionId = form.watch("missionId");
  const selectedMission = missions.find(m => m.id === selectedMissionId);
  const hospitalOptions = (selectedMission?.hospitals || []).map(h =>
    typeof h === "string" ? h : h.name
  );

  // --- Auto-save logic ---
  const saveDraft = useCallback(async () => {
    const data = form.getValues();
    const { rest, lists } = splitListFields(data);
    const hasContent = !!(
      data.firstName?.trim() ||
      data.lastName?.trim() ||
      data.chiefComplaint?.trim() ||
      data.city?.trim() ||
      hasListContent(lists)
    );
    if (!hasContent) return false;

    try {
      // Drafts keep the lists as text, one entry per line (converted on publish).
      const payload: Record<string, any> = {
        ...rest,
        ...draftListPayload(lists),
        missionId: data.missionId || undefined,
        hospital: data.hospital || undefined,
        phone: {
          countryCode: data.phone.countryCode,
          phoneNumber: data.phone.phoneNumber,
        },
      };

      if (editingDraftId) {
        // Update existing draft
        const res = await fetch("/api/patient/drafts", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: editingDraftId, ...payload }),
        });
        return res.ok;
      } else {
        // Create new draft
        const res = await fetch("/api/patient/drafts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const result = await res.json();
          if (result.data?.id) setEditingDraftId(result.data.id);
          return true;
        }
        return false;
      }
    } catch (err) {
      console.error("Auto-save failed:", err);
      return false;
    }
  }, [form, editingDraftId]);

  // Watch all form values for auto-save trigger
  const watchedValues = form.watch();

  // Initialization delay then start auto-saving on form changes
  useEffect(() => {
    isInitializedRef.current = false;
    const t = setTimeout(() => { isInitializedRef.current = true; }, 500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!isInitializedRef.current) return;

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);

    autoSaveTimerRef.current = setTimeout(async () => {
      setAutoSaveStatus("saving");
      const [success] = await Promise.all([
        saveDraft(),
        new Promise(r => setTimeout(r, 800)),
      ]);
      setAutoSaveStatus(success ? "saved" : "idle");
      if (success) setTimeout(() => setAutoSaveStatus("idle"), 2000);
    }, 2000);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [watchedValues, saveDraft]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = async (data: CreatePatientFormValues) => {
    setError(null);
    setSubmitting(true);
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);

    const { rest, lists } = splitListFields(data);
    const dateError = formListsDateError(lists);
    if (dateError) {
      setError(dateError);
      setSubmitting(false);
      return;
    }

    try {
      const formattedData: Record<string, any> = {
        ...rest,
        missionId: data.missionId || undefined,
        hospital: data.hospital || undefined,
        phone: {
          countryCode: data.phone.countryCode,
          phoneNumber: data.phone.phoneNumber,
        },
      };

      if (editingDraftId) {
        // Publish existing draft. Drafts keep the lists as text (one entry per line,
        // "No allergies" for none); publish turns each line into a list row.
        const response = await fetch("/api/patient/drafts/publish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            draftId: editingDraftId,
            ...formattedData,
            requireGender: true,
            ...draftListPayload(lists),
          }),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || "Failed to publish patient.");
        }
      } else {
        // Create new published patient with its list rows in the same request.
        const listItems = formListItems(lists);
        const response = await fetch("/api/patient", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...formattedData,
            requireGender: true,
            ...(listItems.length > 0 ? { listItems } : {}),
          }),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(
            [result.message, result.error].filter(Boolean).join(" ") || "Failed to create patient.",
          );
        }
      }

      router.push("/patient-dashboard");
    } catch (err) {
      console.error("Error creating patient:", err);
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)} className="flex flex-col gap-6">
        {/* Auto-save indicator */}
        {autoSaveStatus !== "idle" && (
          <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            {autoSaveStatus === "saving" ? (
              <>
                <Save className="w-3.5 h-3.5" />
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              </>
            ) : (
              <span className="text-green-600">Saved</span>
            )}
          </div>
        )}

        {error && <p className="text-destructive mb-4">{error}</p>}

        {/* First Name */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="firstName" className="text-sm text-primary">
            First Name *
          </Label>
          <TextFormField
            fieldName="firstName"
            fieldLabel=""
            placeholder=""
            error={form.formState.errors.firstName?.message}
            className="rounded-md border-border shadow-xl focus:ring-0 focus:border-border"
          />
        </div>

        {/* Last Name */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="lastName" className="text-sm text-primary">
            Last Name *
          </Label>
          <TextFormField
            fieldName="lastName"
            fieldLabel=""
            placeholder=""
            error={form.formState.errors.lastName?.message}
            className="rounded-md border-border shadow-xl focus:ring-0 focus:border-border"
          />
        </div>

        {/* Date of Birth */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="dob" className="text-sm text-primary">
            Date of Birth
          </Label>
          <div className="shadow-xl">
            <DatePickerFormField name="dob" label="" type="past" required dateOnly form="new_patient" />
          </div>
        </div>

        {/* Gender (required, Q90): the chart and OpenEMR need it */}
        <div className="flex flex-col gap-2">
          <Label id="gender-label" className="text-sm text-primary">
            Gender *
          </Label>
          <Controller
            control={form.control}
            name="gender"
            rules={{ required: "Choose the patient's gender" }}
            render={({ field, fieldState }) => (
              <>
                <RadioCard.Root
                  value={field.value}
                  onValueChange={field.onChange}
                  aria-labelledby="gender-label"
                  aria-required="true"
                  aria-invalid={fieldState.error ? "true" : undefined}
                  data-testid="gender"
                  className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                >
                  {GENDER_VALUES.map((g) => (
                    <RadioCard.Item key={g} value={g} className="shadow-xl">
                      <div className="text-center font-medium text-sm">{g}</div>
                    </RadioCard.Item>
                  ))}
                </RadioCard.Root>
                {fieldState.error?.message && (
                  <p role="alert" className="text-sm text-destructive">
                    {fieldState.error.message}
                  </p>
                )}
              </>
            )}
          />
        </div>

        {/* Language */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="language" className="text-sm text-primary">
            Language
          </Label>
          <SelectFormField
            classNames="shadow-xl"
            selectOptions={LANGUAGE_OPTIONS}
            form={form}
            fieldName="language"
            fieldLabel=""
          />
        </div>

        {/* Chief Complaint */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="chiefComplaint" className="text-sm text-primary">
            Chief Complaint
          </Label>
          <TextFormField
            fieldName="chiefComplaint"
            fieldLabel=""
            placeholder=""
            multiline={true}
            rows={4}
            error={form.formState.errors.chiefComplaint?.message}
            className="rounded-md border-border focus:ring-0 focus:border-primary shadow-xl"
          />
        </div>

        {/* Problems, surgeries, family history: each filled entry becomes one list row */}
        {HISTORY_LISTS.map(({ field, kind, testName, detail }) => (
          <div key={field} className="flex flex-col gap-2">
            <Label htmlFor={`${testName}-0`} className="text-sm text-primary">
              {shownKindCopy(kind).title}
            </Label>
            <ListEntriesInput
              name={testName}
              values={form.watch(field)}
              onChange={(next) => form.setValue(field, next)}
              placeholder={shownKindCopy(kind).textPlaceholder}
              addLabel={addAnotherLabel(kind)}
              removeLabel="Remove"
              maxLength={ENTRY_MAX_LENGTH}
              maxEntries={MAX_ENTRIES}
              inputClassName="rounded-md border-border focus:ring-0 shadow-xl"
              detail={
                detail
                  ? {
                      values: form.watch(detail.field),
                      onChange: (next) => form.setValue(detail.field, next),
                      label: shown(detail.label),
                      type: detail.type,
                      placeholder: shown(detail.placeholder) ?? undefined,
                      maxLength: ENTRY_MAX_LENGTH,
                    }
                  : undefined
              }
            />
          </div>
        ))}

        {/* Current Medications */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <Label className="text-sm text-primary">
              Currently taking any medications?
            </Label>
            <RadioCard.Root
              value={form.watch("medicationAnswer")}
              onValueChange={(value) =>
                form.setValue("medicationAnswer", value as CreatePatientFormValues["medicationAnswer"])
              }
              className="flex gap-3"
            >
              {[
                { value: "yes", label: "Yes" },
                { value: "no", label: "No" },
              ].map((option) => (
                <RadioCard.Item key={option.value} value={option.value} className="flex-1">
                  <div className="text-center font-medium text-sm">{option.label}</div>
                </RadioCard.Item>
              ))}
            </RadioCard.Root>
          </div>

          {form.watch("medicationAnswer") === "yes" && (
            <ListEntriesInput
              name="medication"
              values={form.watch("medicationItems")}
              onChange={(next) => form.setValue("medicationItems", next)}
              placeholder="Medicine (name and dose)"
              addLabel="Add another medicine"
              removeLabel="Remove"
              inputClassName="rounded-md border-border focus:ring-0 shadow-xl"
            />
          )}
        </div>

        {/* Allergies */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <Label className="text-sm text-primary">
              Do you have any allergies?
            </Label>
            <RadioCard.Root
              value={form.watch("allergyAnswer")}
              onValueChange={(value) => form.setValue("allergyAnswer", value as AllergyAnswer)}
              className="flex gap-3"
            >
              {[
                { value: "yes", label: "Yes" },
                { value: "none", label: "No allergies" },
              ].map((option) => (
                <RadioCard.Item key={option.value} value={option.value} className="flex-1">
                  <div className="text-center font-medium text-sm">{option.label}</div>
                </RadioCard.Item>
              ))}
            </RadioCard.Root>
          </div>

          {form.watch("allergyAnswer") === "yes" && (
            <ListEntriesInput
              name="allergy"
              values={form.watch("allergyItems")}
              onChange={(next) => form.setValue("allergyItems", next)}
              placeholder="Allergy"
              addLabel="Add another allergy"
              removeLabel="Remove"
              inputClassName="rounded-md border-border focus:ring-0 shadow-xl"
            />
          )}
        </div>

        {/* City */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="city" className="text-sm text-primary">
            City
          </Label>
          <TextFormField
            fieldName="city"
            fieldLabel=""
            placeholder=""
            error={form.formState.errors.city?.message}
            className="rounded-md border-border shadow-xl focus:ring-0 focus:border-border"
          />
        </div>

        {/* Country */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="country" className="text-sm text-primary">
            Country
          </Label>
          <SelectFormField
            classNames="shadow-xl"
            selectOptions={CountriesList}
            form={form}
            fieldName="country"
            fieldLabel=""
          />
        </div>

        {/* Mission */}
        <div className="flex flex-col gap-2">
          <Label className="text-sm text-primary">
            Mission
          </Label>
          <select
            value={form.watch("missionId")}
            onChange={(e) => {
              form.setValue("missionId", e.target.value);
              const mission = missions.find(m => m.id === e.target.value);
              form.setValue("hospital", mission?.defaultIntakeHospital || "");
            }}
            className="w-full h-10 rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xl"
          >
            <option value="">No mission selected</option>
            {missions
              .sort((a, b) => {
                const order: Record<string, number> = { active: 0, planned: 1, completed: 2 };
                return (order[a.status] ?? 3) - (order[b.status] ?? 3);
              })
              .map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.country}){m.isActiveIntake ? " - Active Intake" : ""}
                </option>
              ))}
          </select>
        </div>

        {/* Hospital */}
        <div className="flex flex-col gap-2">
          <Label className="text-sm text-primary">
            Hospital
          </Label>
          <select
            value={form.watch("hospital")}
            onChange={(e) => form.setValue("hospital", e.target.value)}
            disabled={!selectedMissionId || hospitalOptions.length === 0}
            className="w-full h-10 rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xl disabled:opacity-50"
          >
            <option value="">
              {!selectedMissionId ? "Select a mission first" :
               hospitalOptions.length === 0 ? "No hospitals for this mission" : "Not assigned"}
            </option>
            {hospitalOptions.map(h => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>
        </div>

        {/* Phone */}
        <div className="flex flex-col gap-2 shadow-xl">
          <Label htmlFor="phone" className="text-sm text-primary">
            Phone
          </Label>
          <PhoneFormField
            form={form}
            fieldName="phone"
            fieldLabel=""
            placeholder="### - ### - ####"
            required
          />
        </div>

        {/* Specialty */}
        <div className="flex flex-col gap-2">
          <Label htmlFor="specialty" className="text-sm text-primary">
            Specialty
          </Label>
          <SelectFormField
            classNames="shadow-xl"
            selectOptions={specialtyChoices(specialtyOptions, [form.watch("specialty")])}
            form={form}
            fieldName="specialty"
            fieldLabel=""
          />
        </div>

        {/* Submit Button */}
        <div className="flex justify-center pt-4">
          <Button
            type="submit"
            disabled={submitting || !isValid}
            className={`rounded-full px-6 py-2 flex items-center gap-2 transition-all ${
              isValid
                ? "bg-primary hover:bg-primary/90 text-primary-foreground"
                : "bg-muted text-muted-foreground cursor-not-allowed"
            }`}
          >
            <Plus className="w-4 h-4" />
            <SendHorizonal className="w-4 h-4" />
            {submitting ? "Creating..." : "Create Patient"}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}
