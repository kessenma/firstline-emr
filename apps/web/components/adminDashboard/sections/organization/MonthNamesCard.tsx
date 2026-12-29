// apps/web/components/adminDashboard/sections/organization/MonthNamesCard.tsx
//
// Admin → Organization Profile: which month names each form's date field shows by default
// (open-prs board PR-Q20; docs/features/date-entry/month-name-sets.md). Each choice shows the
// names patients will see. Each select saves on change. On a demo the selects are shown and
// locked: a change would apply to every visitor.
"use client"

import { Loader2 } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DATE_FORMS,
  DATE_FORM_TEXT,
  FORM_MONTH_NAME_CHOICES,
  MONTH_NAME_SET_TEXT,
  monthLabels,
  monthSampleMonths,
  type DateForm,
  type FormMonthNames,
  type MonthNameSet,
} from "@firstline/shared/patient-utils"
import { useDemo } from "@/components/demo/useDemo"
import { DEMO_SECTION_NOTE } from "@/lib/demo/adminSections"
import { useMonthNamesViewModel } from "./MonthNamesViewModel"

/**
 * A choice as the admin sees it: its name, then three months as the form shows them, the same
 * three for every choice of a select (monthSampleMonths: May to July for Arabic, where the
 * Moroccan names start like the Egyptian and Gulf ones). The months are wrapped in a bidi isolate
 * so Arabic names keep their order inside the English option text. The selects sit one under the
 * other: side by side they cut off the months, which is where the Arabic choices differ.
 */
const choiceText = (set: MonthNameSet, among: readonly MonthNameSet[]) => {
  const labels = monthLabels(set)
  const months = monthSampleMonths(among).map((m) => labels[m])
  // Arabic-script names are listed with the Arabic comma, read right to left inside the isolate.
  const sample = months.join(/[\u0600-\u06FF]/.test(months[0]) ? "، " : ", ")
  return `${MONTH_NAME_SET_TEXT[set]} (\u2068${sample}…\u2069)`
}

const SELECT_CLASS =
  "flex h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2 py-1 text-sm text-foreground shadow-xs focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"

function Choice<K extends keyof FormMonthNames>({
  form,
  name,
  label,
  value,
  sets,
  disabled,
  onChange,
}: {
  form: DateForm
  name: K
  label: string
  value: FormMonthNames[K]
  sets: readonly FormMonthNames[K][]
  disabled: boolean
  onChange: (form: DateForm, name: K, value: FormMonthNames[K]) => void
}) {
  return (
    <label className="flex w-full max-w-xl flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <select
        data-month-names={`${form}.${name}`}
        className={SELECT_CLASS}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(form, name, e.target.value as FormMonthNames[K])}
      >
        {sets.map((set) => (
          <option key={set} value={set}>
            {name === "show"
              ? set === "names"
                ? `Number and name (${monthLabels("en").slice(0, 2).join(", ")}…)`
                : `${MONTH_NAME_SET_TEXT.numbers} (1, 2…)`
              : choiceText(set as MonthNameSet, sets as readonly MonthNameSet[])}
          </option>
        ))}
      </select>
    </label>
  )
}

export function MonthNamesCard() {
  const vm = useMonthNamesViewModel()
  const demo = useDemo() !== null
  const locked = demo || vm.saving

  const change = <K extends keyof FormMonthNames>(form: DateForm, name: K, value: FormMonthNames[K]) => {
    if (vm.settings[form][name] !== value) vm.save({ [form]: { [name]: value } })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Month names in date fields</CardTitle>
        <CardDescription>
          Date fields ask for the day, the month and the year. Pick which month names each form shows first. The
          month&apos;s number always stays next to its name. Whoever fills in the form can switch to the other names,
          or to numbers only, under the field. Stored dates don&apos;t change.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {demo && <p className="text-sm text-muted-foreground">{DEMO_SECTION_NOTE}: the settings are shown, not changed.</p>}
        {vm.loading ? (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : vm.loadError ? (
          <p className="text-red-700 dark:text-red-400">{vm.loadError}</p>
        ) : (
          DATE_FORMS.map((form) => {
            const s = vm.settings[form]
            const locales = DATE_FORM_TEXT[form].locales
            return (
              <div key={form} data-month-names-form={form} className="flex flex-col gap-2 border-b border-border pb-4 last:border-b-0 last:pb-0">
                <div className="text-sm font-medium">
                  {DATE_FORM_TEXT[form].label}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">{DATE_FORM_TEXT[form].help}</span>
                </div>
                <div className="flex flex-col gap-3">
                  <Choice form={form} name="show" label="Months show" value={s.show} sets={FORM_MONTH_NAME_CHOICES.show} disabled={locked} onChange={change} />
                  {locales.includes("ar") && (
                    <Choice form={form} name="arabic" label="In Arabic" value={s.arabic} sets={FORM_MONTH_NAME_CHOICES.arabic} disabled={locked || s.show === "numbers"} onChange={change} />
                  )}
                  {locales.includes("fa") && (
                    <Choice form={form} name="farsi" label="In Farsi" value={s.farsi} sets={FORM_MONTH_NAME_CHOICES.farsi} disabled={locked || s.show === "numbers"} onChange={change} />
                  )}
                </div>
              </div>
            )
          })
        )}
      </CardContent>
    </Card>
  )
}

export default MonthNamesCard
