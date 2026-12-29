// apps/web/components/adminDashboard/sections/beta-features/anesthesia/DrugListCard.tsx
// The organization's drug pick list (plan D9): list, add, edit, switch off. While nothing is
// saved the built-in draft list is used, and the card says so.
//
// A pick list, not a rulebook: a name, the strengths stocked, the usual unit and route, and two
// marks. There is no dose, range or limit field here, and none may be added.
//
// Mounted twice, as one editor: in the admin's settings, and on a mission's Anesthesia settings
// page for a caller the server says may change the list (round 2, phase 6C). The card decides no
// right: a save the server refuses is shown as the server said it. A row someone changed
// meanwhile keeps the form open with what was typed; a right that ended turns the card
// read-only and keeps the text so it can be copied.
"use client"

import { useState } from "react"
import { Loader2, Pencil, Plus } from "lucide-react"
import {
  BUILT_IN_IN_USE,
  DRUG_LIST,
  NO_ANTIBIOTIC_ON_LIST,
  OWN_LIST_IN_USE,
  ROUTES,
  UNITS,
  antibioticReminderCannotClear,
  builtInDrugInputs,
  drugDraftFrom,
  emptyDrugDraft,
  readDrugDraft,
  type DrugDraft,
  type DrugListRow,
  afterListSave,
  type ListSaveRefusal,
} from "@firstline/shared/anesthesia"
import { ListHistory, ListSaveProblem } from "@/components/anesthesia-settings/ListHistory"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DemoBlockedSection } from "@/components/adminDashboard/shared/DemoBlockedSection"
import { demoBlockedPart } from "@/lib/demo/adminSections"
import { Switch } from "@/components/ui/switch"
import { whoAndWhen } from "./AnesthesiaSettingsViewModel"
import type { ListsEditorModel } from "./listsEditor"

const input = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
const labelText = "flex flex-col justify-end gap-1 text-xs text-muted-foreground"

function withOwn(options: readonly string[], value: string): string[] {
  return value && !options.includes(value) ? [...options, value] : [...options]
}

export function DrugForm({
  draft,
  onChange,
  onSave,
  onCancel,
  saving,
  errors,
  readOnly,
}: {
  draft: DrugDraft
  onChange: (next: DrugDraft) => void
  onSave: () => void
  onCancel: () => void
  saving: boolean
  errors: string[]
  /** The right ended while the form was open: what was typed stays, and nothing can be sent. */
  readOnly: boolean
}) {
  const set = <K extends keyof DrugDraft>(key: K, value: DrugDraft[K]) => onChange({ ...draft, [key]: value })
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-primary p-4" data-drug-form data-read-only={readOnly ? "yes" : "no"}>
      <span className="text-sm font-semibold text-foreground">{draft.key ? `Edit ${draft.name || "the drug"}` : "Add a drug"}</span>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label className={labelText}>
          <span>Name</span>
          <input className={input} value={draft.name} readOnly={readOnly} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className={labelText}>
          <span>Strengths stocked (as written on the ampoule, commas between)</span>
          <input className={input} value={draft.strengths} placeholder="0.5%, 50 mg/ml" readOnly={readOnly} onChange={(e) => set("strengths", e.target.value)} />
        </label>
        <label className={labelText}>
          <span>Unit it is usually written in</span>
          <select className={input} value={draft.unit} disabled={readOnly} onChange={(e) => set("unit", e.target.value)}>
            {withOwn(UNITS, draft.unit).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
        </label>
        <label className={labelText}>
          <span>Usual route</span>
          <select className={input} value={draft.route} disabled={readOnly} onChange={(e) => set("route", e.target.value)}>
            {withOwn(ROUTES, draft.route).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" className="h-4 w-4" checked={draft.controlled} disabled={readOnly} onChange={(e) => set("controlled", e.target.checked)} />
          <span>Controlled drug (gets a line in the controlled-drug log)</span>
        </label>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" className="h-4 w-4" checked={draft.antibiotic} disabled={readOnly} onChange={(e) => set("antibiotic", e.target.checked)} />
          <span>Antibiotic (counts for the reminder before incision)</span>
        </label>
      </div>
      {errors.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-red-700 dark:text-red-400">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {!readOnly && (
          <Button intent="primary" type="button" size="sm" onClick={onSave} disabled={saving} data-drug-save>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save the drug
          </Button>
        )}
        <Button type="button" size="sm" intent="outline" onClick={onCancel} disabled={saving}>
          {readOnly ? "Close" : "Cancel"}
        </Button>
      </div>
    </div>
  )
}

export function DrugListCard({ vm }: { vm: ListsEditorModel }) {
  const [draft, setDraft] = useState<DrugDraft | null>(null)
  // The time the edited row carried when its form was opened: the server refuses the save when
  // the row was changed since.
  const [basedOn, setBasedOn] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [refusal, setRefusal] = useState<ListSaveRefusal | null>(null)
  const locked = vm.locked !== null
  const rows = vm.drugs
  const own = rows.length > 0
  const keys = rows.map((r) => r.key)
  // On a demo the list is shown and nothing about it can be changed.
  const off = vm.demo ? demoBlockedPart("beta-features/drug-list") : null

  const close = () => {
    setDraft(null)
    setBasedOn(null)
    setErrors([])
    setRefusal(null)
  }
  const save = async () => {
    if (!draft || locked) return
    const read = readDrugDraft(draft, keys, rows)
    if (!read.ok) return setErrors(read.errors)
    setErrors([])
    const outcome = await vm.saveDrugs([{ ...read.value, ...(basedOn ? { basedOnUpdatedAt: basedOn } : {}) }])
    const next = afterListSave(outcome)
    if (next.closeForm) close()
    else setRefusal(next.refusal)
  }
  const setActive = async (row: DrugListRow, active: boolean) => {
    const read = readDrugDraft({ ...drugDraftFrom(row), active }, keys)
    if (!read.ok) return
    const outcome = await vm.saveDrugs([{ ...read.value, basedOnUpdatedAt: row.updatedAt }])
    setRefusal(outcome.ok ? null : outcome.refusal)
  }
  const copyBuiltIn = async () => {
    const outcome = await vm.saveDrugs(builtInDrugInputs())
    setRefusal(outcome.ok ? null : outcome.refusal)
  }

  return (
    <Card data-anesthesia-setting="drug-list">
      <CardHeader>
        <CardTitle>Drug list</CardTitle>
        <CardDescription>
          The drugs offered when a dose is charted. A pick list only: it holds no dose and no limit, and the app
          never proposes one. A drug that is switched off is no longer offered; doses already charted keep its name.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground" data-drug-list-state={own ? "own" : "built-in"}>
          {own ? OWN_LIST_IN_USE : BUILT_IN_IN_USE}
        </p>
        {/* A plain line, no mark is made for the admin: marking a drug stays their decision. */}
        {antibioticReminderCannotClear(rows, vm.templates) && (
          <p className="text-sm font-medium text-foreground" data-drug-list-no-antibiotic>
            {NO_ANTIBIOTIC_ON_LIST}
          </p>
        )}

        {own ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm text-foreground">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-1 pr-3 font-medium">Drug</th>
                  <th className="py-1 pr-3 font-medium">Strengths stocked</th>
                  <th className="py-1 pr-3 font-medium">Unit</th>
                  <th className="py-1 pr-3 font-medium">Route</th>
                  <th className="py-1 pr-3 font-medium">Marks</th>
                  <th className="py-1 pr-3 font-medium">Last changed</th>
                  <th className="py-1 pr-3 font-medium">Offered</th>
                  <th className="py-1 font-medium">Edit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className={`border-b border-border last:border-b-0 ${row.active ? "" : "text-muted-foreground"}`} data-drug={row.key}>
                    <td className="py-2 pr-3 font-medium">{row.name}</td>
                    <td className="py-2 pr-3">{row.strengths.join(", ") || "none listed"}</td>
                    <td className="py-2 pr-3">{row.unit}</td>
                    <td className="py-2 pr-3">{row.route}</td>
                    <td className="py-2 pr-3">{[row.controlled ? "Controlled" : "", row.antibiotic ? "Antibiotic" : ""].filter(Boolean).join(", ") || "none"}</td>
                    <td className="py-2 pr-3 text-xs">{whoAndWhen(row.updatedByName, row.updatedAt) ?? "not recorded"}</td>
                    <td className="py-2 pr-3">
                      <div className="flex items-center gap-2">
                        <Switch
                          checked={row.active}
                          disabled={vm.savingDrugs || !!off || locked}
                          aria-label={`${row.name}: ${row.active ? "offered" : "switched off"}`}
                          onCheckedChange={(next) => void setActive(row, next)}
                        />
                        <span className="text-xs">{row.active ? "On" : "Off"}</span>
                      </div>
                    </td>
                    <td className="py-2">
                      <Button
                        type="button"
                        intent="outline"
                        size="sm"
                        aria-label={`Edit ${row.name}`}
                        disabled={!!off || locked}
                        onClick={() => {
                          setErrors([])
                          setRefusal(null)
                          setBasedOn(row.updatedAt)
                          setDraft(drugDraftFrom(row))
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-foreground">The built-in list</span>
            <p className="text-sm text-muted-foreground">{DRUG_LIST.map((d) => `${d.name} (${d.unit}, ${d.route})`).join(" · ")}</p>
          </div>
        )}

        {!off && <ListSaveProblem refusal={refusal} locked={vm.locked} formOpen={draft !== null} />}
        {off ? (
          <DemoBlockedSection section={off} />
        ) : draft ? (
          <DrugForm draft={draft} onChange={setDraft} onSave={save} onCancel={close} saving={vm.savingDrugs} errors={errors} readOnly={locked} />
        ) : locked ? null : (
          <div className="flex flex-wrap gap-2">
            <Button intent="primary"
              type="button"
              size="sm"
              onClick={() => {
                setErrors([])
                setRefusal(null)
                setBasedOn(null)
                setDraft(emptyDrugDraft(rows.length))
              }}
              data-drug-add
            >
              <Plus className="mr-2 h-4 w-4" />
              Add a drug
            </Button>
            {!own && (
              <Button type="button" size="sm" intent="outline" disabled={vm.savingDrugs} onClick={() => void copyBuiltIn()} data-drug-copy-built-in>
                {vm.savingDrugs && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Start from the built-in list
              </Button>
            )}
          </div>
        )}
        {!own && !draft && !off && !locked && (
          <p className="text-xs text-muted-foreground">
            Once you save one drug, your own list is used instead of the built-in one. Start from the built-in list to
            keep its drugs and change them.
          </p>
        )}
        <ListHistory list="drug_list" state={vm.history} demo={vm.demo} />
      </CardContent>
    </Card>
  )
}

export default DrugListCard
