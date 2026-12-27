// apps/web/components/adminDashboard/sections/beta-features/anesthesia/TemplatesCard.tsx
// The organization's case templates (plan D5): list, add, edit, switch off. While nothing is
// saved the five built-in drafts are used, and the card says so.
//
// A template holds only the order of steps, which drugs show as buttons and which reminders
// apply. It charts nothing by itself, and there is no dose field anywhere on this card.
"use client"

import { useState } from "react"
import { ArrowDown, ArrowUp, Loader2, Pencil, Plus, X } from "lucide-react"
import {
  BUILT_IN_IN_USE,
  OWN_LIST_IN_USE,
  REMINDER_OPTIONS,
  STEP_LABELS,
  STEP_OPTIONS,
  TECHNIQUES,
  TEMPLATES,
  builtInTemplateInputs,
  drugChoices,
  emptyTemplateDraft,
  moved,
  readTemplateDraft,
  stepsLine,
  templateDraftFrom,
  toggled,
  type CaseTemplateRow,
  type StepKind,
  type TemplateDraft,
} from "@firstline/shared/anesthesia"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DemoBlockedSection } from "@/components/adminDashboard/shared/DemoBlockedSection"
import { demoBlockedPart } from "@/lib/demo/adminSections"
import { Switch } from "@/components/ui/switch"
import { whoAndWhen, type AnesthesiaSettingsViewModel } from "./AnesthesiaSettingsViewModel"

const input = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
const labelText = "flex flex-col justify-end gap-1 text-xs text-muted-foreground"
const legend = "text-sm font-semibold text-foreground"

function TemplateForm({
  draft,
  drugs,
  onChange,
  onSave,
  onCancel,
  saving,
  errors,
}: {
  draft: TemplateDraft
  drugs: { key: string; name: string }[]
  onChange: (next: TemplateDraft) => void
  onSave: () => void
  onCancel: () => void
  saving: boolean
  errors: string[]
}) {
  const set = <K extends keyof TemplateDraft>(key: K, value: TemplateDraft[K]) => onChange({ ...draft, [key]: value })
  const notInOrder = STEP_OPTIONS.filter((s) => !draft.steps.includes(s.key))
  // A button whose drug is no longer on the list stays visible so it can be taken off.
  const buttons = [...drugs, ...draft.drugButtons.filter((k) => !drugs.some((d) => d.key === k)).map((k) => ({ key: k, name: `${k} (not on the drug list)` }))]
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-primary p-4" data-template-form>
      <span className={legend}>{draft.key ? `Edit ${draft.name || "the template"}` : "Add a template"}</span>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className={labelText}>
          <span>Name</span>
          <input className={input} value={draft.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className={labelText}>
          <span>Technique it starts with</span>
          <select className={input} value={draft.technique} onChange={(e) => set("technique", e.target.value)}>
            <option value="">None</option>
            {[...TECHNIQUES, ...(draft.technique && !TECHNIQUES.includes(draft.technique) ? [draft.technique] : [])].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <span className={legend}>Steps, in order</span>
        {draft.steps.length === 0 && <span className="text-sm text-muted-foreground">No step yet.</span>}
        <ol className="flex flex-col gap-1">
          {draft.steps.map((step, index) => (
            <li key={step} className="flex items-center gap-2 rounded-md border border-border px-2 py-1" data-template-step={step}>
              <span className="w-6 shrink-0 text-xs tabular-nums text-muted-foreground">{`${index + 1}.`}</span>
              <span className="min-w-0 flex-1 text-sm text-foreground">{STEP_LABELS[step] ?? step}</span>
              <Button type="button" intent="outline" size="sm" aria-label="Move up" disabled={index === 0} onClick={() => set("steps", moved(draft.steps, index, -1))}>
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                intent="outline"
                size="sm"
                aria-label="Move down"
                disabled={index === draft.steps.length - 1}
                onClick={() => set("steps", moved(draft.steps, index, 1))}
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button type="button" intent="outline" size="sm" aria-label="Take out of the order" onClick={() => set("steps", draft.steps.filter((s) => s !== step))}>
                <X className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ol>
        {notInOrder.length > 0 && (
          <label className={labelText}>
            <span>Add a step</span>
            <select
              className={`${input} md:w-80`}
              value=""
              onChange={(e) => {
                if (e.target.value) set("steps", [...draft.steps, e.target.value as StepKind])
              }}
            >
              <option value="">Pick a step…</option>
              {notInOrder.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className={legend}>Drugs shown as buttons</span>
        <span className="text-xs text-muted-foreground">A button only opens the dose form with the drug{"'"}s name filled in. The dose is always typed.</span>
        <div className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          {buttons.map((d) => (
            <label key={d.key} className="flex items-center gap-2 text-sm text-foreground">
              <input type="checkbox" className="h-4 w-4" checked={draft.drugButtons.includes(d.key)} onChange={() => set("drugButtons", toggled(draft.drugButtons, d.key))} />
              <span>{d.name}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className={legend}>Reminders</span>
        {REMINDER_OPTIONS.map((r) => (
          <label key={r.key} className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" className="h-4 w-4" checked={draft.reminders.includes(r.key)} onChange={() => set("reminders", toggled(draft.reminders, r.key))} />
            <span>{r.label}</span>
          </label>
        ))}
        <span className="text-xs text-muted-foreground">A reminder is a line on the Missing list. It makes no sound and never judges a value.</span>
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-red-700 dark:text-red-400">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button intent="primary" type="button" size="sm" onClick={onSave} disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save the template
        </Button>
        <Button type="button" size="sm" intent="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

export function TemplatesCard({ vm }: { vm: AnesthesiaSettingsViewModel }) {
  const [draft, setDraft] = useState<TemplateDraft | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const rows = vm.templates
  const own = rows.length > 0
  const keys = rows.map((r) => r.key)
  // On a demo the templates are shown and nothing about them can be changed.
  const off = vm.demo ? demoBlockedPart("beta-features/templates") : null
  const drugs = drugChoices(vm.drugs)
  const drugName = (key: string) => drugs.find((d) => d.key === key)?.name ?? key

  const save = async () => {
    if (!draft) return
    const read = readTemplateDraft(draft, keys, rows)
    if (!read.ok) return setErrors(read.errors)
    setErrors([])
    if (await vm.saveTemplates([read.value])) setDraft(null)
  }
  const setActive = (row: CaseTemplateRow, active: boolean) => {
    const read = readTemplateDraft({ ...templateDraftFrom(row), active }, keys)
    if (read.ok) void vm.saveTemplates([read.value])
  }

  const shown = own
    ? rows.map((row) => ({ row, key: row.key, name: row.name, steps: row.steps, drugButtons: row.drugButtons, reminders: row.reminders, active: row.active }))
    : TEMPLATES.map((t) => ({ row: null, key: t.key, name: t.name, steps: t.steps, drugButtons: t.drugButtons, reminders: t.reminders, active: true }))

  return (
    <Card data-anesthesia-setting="templates">
      <CardHeader>
        <CardTitle>Templates</CardTitle>
        <CardDescription>
          A template sets up a case: the order of its steps, which drugs show as buttons and which reminders apply.
          It holds no dose and charts nothing by itself. A template that is switched off is no longer offered for
          new cases; cases already charted keep theirs.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground" data-templates-state={own ? "own" : "built-in"}>
          {own ? OWN_LIST_IN_USE : BUILT_IN_IN_USE}
        </p>

        <ul className="flex flex-col gap-3">
          {shown.map((t) => (
            <li key={t.key} className={`flex flex-col gap-2 rounded-lg border border-border p-3 ${t.active ? "" : "opacity-70"}`} data-template={t.key}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">{t.name}</span>
                {t.row && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{t.active ? "On" : "Off"}</span>
                    <Switch
                      checked={t.active}
                      disabled={vm.savingTemplates || !!off}
                      aria-label={`${t.name}: ${t.active ? "offered" : "switched off"}`}
                      onCheckedChange={(next) => t.row && setActive(t.row, next)}
                    />
                    <Button
                      type="button"
                      intent="outline"
                      size="sm"
                      aria-label={`Edit ${t.name}`}
                      disabled={!!off}
                      onClick={() => {
                        setErrors([])
                        if (t.row) setDraft(templateDraftFrom(t.row))
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </div>
              <span className="text-sm text-foreground">{`Steps: ${stepsLine(t.steps) || "none"}`}</span>
              <span className="text-sm text-foreground">{`Drug buttons: ${t.drugButtons.map(drugName).join(" · ") || "none"}`}</span>
              <span className="text-sm text-foreground">
                {`Reminders: ${t.reminders.map((k) => REMINDER_OPTIONS.find((r) => r.key === k)?.label ?? k).join("; ") || "none"}`}
              </span>
              {t.row && <span className="text-xs text-muted-foreground">{`Last changed: ${whoAndWhen(t.row.updatedByName, t.row.updatedAt) ?? "not recorded"}`}</span>}
            </li>
          ))}
        </ul>

        {off ? (
          <DemoBlockedSection section={off} />
        ) : draft ? (
          <TemplateForm draft={draft} drugs={drugs} onChange={setDraft} onSave={save} onCancel={() => setDraft(null)} saving={vm.savingTemplates} errors={errors} />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button intent="primary"
              type="button"
              size="sm"
              onClick={() => {
                setErrors([])
                setDraft(emptyTemplateDraft(rows.length))
              }}
              data-template-add
            >
              <Plus className="mr-2 h-4 w-4" />
              Add a template
            </Button>
            {!own && (
              <Button
                type="button"
                size="sm"
                intent="outline"
                disabled={vm.savingTemplates}
                onClick={() => void vm.saveTemplates(builtInTemplateInputs())}
                data-template-copy-built-in
              >
                {vm.savingTemplates && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Start from the built-in templates
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default TemplatesCard
