// apps/web/components/patient-chart/patient-info/PatientMonthNamesField.tsx
//
// Patient Info's row for the patient's month names (open-prs board, PR-Q25: "Both: browser on
// intake, record once they're a patient"). The intake form saves the names the patient switched
// to on their record; the date field on their own forms starts with them. Staff see the choice
// here and can change it or put it back to the form's default with Edit / Save Information (the
// chart's PATCH, under the chart rule). Patient Info's own date field is an English staff form
// and keeps English names (PR-Q22), so the choice is shown as this row instead.
"use client";

import { useFormContext, useWatch } from "react-hook-form";
import ReadOnlyField from "@/components/form/ReadOnlyField";
import { FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import {
  DATE_ENTRY_LOCALE_BY_LANGUAGE,
  MONTH_NAME_SET_TEXT,
  monthNameSetSample,
  monthNamesDir,
  patientMonthNameChoices,
  patientMonthNamesOr,
  type MonthNameSet,
} from "@firstline/shared/patient-utils";

const LABEL = "Month names";
const DEFAULT_TEXT = "Form default";

/** The date field's language for a patient's language ("Arabic" → "ar"; English otherwise). */
export function patientDateLocale(language: string | null | undefined): string {
  return (language && DATE_ENTRY_LOCALE_BY_LANGUAGE[language]) || "en";
}

/** How a choice is written: its name, then three of its months ("Levantine and Iraqi names", "أيار / حزيران / تموز…"). */
export function patientMonthNamesText(
  set: MonthNameSet | null,
  locale: string,
): { name: string; sample: string | null } {
  if (!set) return { name: DEFAULT_TEXT, sample: null };
  const choices = patientMonthNameChoices(locale, set);
  return { name: MONTH_NAME_SET_TEXT[set], sample: monthNameSetSample(set, choices) };
}

/** The direction of a set's names: its language's ("ar-levant" → Arabic, right to left). */
function setDir(set: MonthNameSet): "rtl" | "ltr" {
  return monthNamesDir(set.split("-")[0]);
}

function Shown({ set, locale }: { set: MonthNameSet | null; locale: string }) {
  const { name, sample } = patientMonthNamesText(set, locale);
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span>{name}</span>
      {sample && (
        <span dir={setDir(set ?? "en")} className="text-muted-foreground">
          {sample}
        </span>
      )}
    </span>
  );
}

export function PatientMonthNamesField({
  isEditing,
  saved,
  language,
}: {
  isEditing: boolean;
  /** The record's value (patients.month_names). */
  saved: unknown;
  /** The patient's language as stored ("Arabic"). */
  language: string | null | undefined;
}) {
  const form = useFormContext();
  // While editing, the choices follow the language picked in the same form.
  const editedLanguage = useWatch({ control: form.control, name: "language" }) as string | undefined;
  const savedSet = patientMonthNamesOr(saved);

  if (!isEditing) {
    return (
      <ReadOnlyField
        fieldName="monthNames"
        fieldLabel={LABEL}
        value={<Shown set={savedSet} locale={patientDateLocale(language)} />}
      />
    );
  }

  const locale = patientDateLocale(editedLanguage ?? language);
  return (
    <FormField
      control={form.control}
      name="monthNames"
      render={({ field }) => {
        const current = patientMonthNamesOr(field.value);
        const choices = patientMonthNameChoices(locale, current);
        return (
          <FormItem className="flex flex-col gap-1 p-2">
            <FormLabel>{LABEL}</FormLabel>
            <FormControl>
              <select
                data-part="patient-month-names"
                value={current ?? ""}
                onChange={(e) => field.onChange(e.target.value === "" ? null : e.target.value)}
                className="flex h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 py-1 text-sm text-foreground shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">{DEFAULT_TEXT}</option>
                {choices.map((choice) => {
                  const { name, sample } = patientMonthNamesText(choice, locale);
                  // An Arabic-script sample is isolated right to left, so its "…" stays at its end.
                  const rtl = setDir(choice) === "rtl";
                  const shown = sample && rtl ? `\u2067${sample}\u2069` : sample;
                  return (
                    <option key={choice} value={choice}>
                      {shown ? `${name} · ${shown}` : name}
                    </option>
                  );
                })}
              </select>
            </FormControl>
            <p className="text-xs text-muted-foreground">
              The date field on the patient&apos;s own forms starts with these. Staff forms keep English names.
            </p>
          </FormItem>
        );
      }}
    />
  );
}
