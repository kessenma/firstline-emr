// apps/web/components/adminDashboard/sections/beta-features/anesthesia/AnesthesiaSettingsView.tsx
// Beta features → Anesthesia record: what an admin sets for it. Shown only while the feature
// is switched on. Four parts: the clearances needed before surgery (plan D16), the local
// anesthetic limit table (D22), the drug list (D9) and the templates (D5).
"use client"

import { Loader2 } from "lucide-react"
import { SURGERY_CLEARANCE_OPTIONS, CLEARED_STATUS } from "@firstline/shared/anesthesia"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DemoBlockedSection } from "@/components/adminDashboard/shared/DemoBlockedSection"
import { BetaBadge } from "@/components/patient-chart/anesthesia/BetaBadge"
import { demoBlockedPart } from "@/lib/demo/adminSections"
import { useAnesthesiaSettingsViewModel, type AnesthesiaSettingsViewModel } from "./AnesthesiaSettingsViewModel"
import { DrugListCard } from "./DrugListCard"
import { LimitTableCard } from "./LimitTableCard"
import { TemplatesCard } from "./TemplatesCard"

export function ClearanceSettingCard({ vm }: { vm: AnesthesiaSettingsViewModel }) {
  const rule = vm.clearance?.rule ?? "triage"
  // On a demo the setting stays as it is: one visitor would change it for everyone.
  const off = vm.demo ? demoBlockedPart("beta-features/clearance-setting") : null
  if (off) {
    return (
      <Card data-anesthesia-setting="clearance">
        <CardHeader>
          <CardTitle>Clearances needed before surgery</CardTitle>
        </CardHeader>
        <CardContent>
          <DemoBlockedSection section={off} />
        </CardContent>
      </Card>
    )
  }
  return (
    <Card data-anesthesia-setting="clearance">
      <CardHeader>
        <CardTitle>Clearances needed before surgery</CardTitle>
        <CardDescription>
          {`A chart shows two marks: "Triage: cleared" and "Anesthesia: ready". Pick which of them a patient needs before the status can be set to ${CLEARED_STATUS}. `}
          The first choice is how the app works without this setting.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {SURGERY_CLEARANCE_OPTIONS.map((option) => (
          <label
            key={option.key}
            className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 ${rule === option.key ? "border-primary" : "border-border"}`}
            data-clearance-rule={option.key}
          >
            <input
              type="radio"
              name="surgery-clearance"
              className="mt-1 h-4 w-4 shrink-0"
              checked={rule === option.key}
              disabled={vm.savingClearance}
              onChange={() => vm.setClearance(option.key)}
            />
            <span className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-foreground">{option.label}</span>
              <span className="text-sm text-muted-foreground">{option.help}</span>
            </span>
          </label>
        ))}
        {vm.savingClearance && (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Saving…
          </span>
        )}
        <p className="text-xs text-muted-foreground">
          Phones that have not been updated keep working. With a choice other than the first, a status they send as
          cleared stays as it was until the marks asked for are in.
        </p>
      </CardContent>
    </Card>
  )
}

export function AnesthesiaSettingsView() {
  const vm = useAnesthesiaSettingsViewModel()
  if (vm.loading) {
    return (
      <div className="flex items-center gap-2 p-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading the anesthesia settings…
      </div>
    )
  }
  if (vm.loadError) return <p className="p-2 text-red-700 dark:text-red-400">{vm.loadError}</p>
  return <AnesthesiaSettingsBody vm={vm} />
}

/** The four parts under their heading, which carries the record's Beta badge. */
export function AnesthesiaSettingsBody({ vm }: { vm: AnesthesiaSettingsViewModel }) {
  return (
    <div className="flex flex-col gap-6" data-anesthesia-settings>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-semibold text-foreground">Anesthesia record: settings</h3>
        <BetaBadge />
      </div>
      <ClearanceSettingCard vm={vm} />
      <LimitTableCard vm={vm} />
      <DrugListCard vm={vm} />
      <TemplatesCard vm={vm} />
    </div>
  )
}

export default AnesthesiaSettingsView
