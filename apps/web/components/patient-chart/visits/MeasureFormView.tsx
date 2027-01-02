// apps/web/components/patient-chart/visits/MeasureFormView.tsx
"use client";
// The vitals form and the labs form. Both start with the visit they go into: "the day's visit"
// (the open visit of that day, else a new in-person one, Q73) or a chosen visit.
import { shown } from "@/lib/i18n/labels";
import { t } from "@firstline/shared/i18n";
import React from "react";
import { AlertTriangle, Plus, X } from "lucide-react";
import { PRE_OP_LABS, VITAL_SIGNS, type EncounterSummary } from "@firstline/shared/visits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  draftBmi,
  localDateOf,
  localTimeOf,
  formatNumber,
  isMeasureVital,
  unitLabel,
  visitLabel,
  vitalsWarnings,
  type LabsDraft,
  type VitalsDraft,
} from "./visitsHelpers";
import { DAY_VISIT, type MeasureForm } from "./VisitsSectionViewModel";
import { MeasureEntryField } from "@/components/units/MeasureEntryField";
import { ClinicalRow } from "@/components/i18n/ClinicalRow";
import { Clinical } from "@firstline/shared/i18n/react";

interface CommonProps {
  choosable: EncounterSummary[];
  dayVisit: EncounterSummary | null;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
}

/**
 * Picking a visit of another day moves "when" to that visit's start (a reading belongs inside
 * its visit); picking the day's visit or a visit of today moves it back to now.
 */
function retarget<D>(form: MeasureForm<D>, target: string, choosable: EncounterSummary[]): MeasureForm<D> {
  const now = new Date();
  const visit = choosable.find((v) => v.id === target);
  const start = visit ? new Date(visit.startAt) : null;
  const at = start && localDateOf(start) !== localDateOf(now) ? start : now;
  return { ...form, target, date: localDateOf(at), time: localTimeOf(at) };
}

function TargetAndTime<D>({
  form,
  onChange,
  choosable,
  dayVisit,
  idPrefix,
}: {
  form: MeasureForm<D>;
  onChange: (form: MeasureForm<D>) => void;
  choosable: EncounterSummary[];
  dayVisit: EncounterSummary | null;
  idPrefix: string;
}) {
  const dayLabel = dayVisit
    ? t("The day's visit ({visit})", { visit: visitLabel(dayVisit, false) })
    : t("The day's visit (a new in-person visit)");
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-visit`}>Visit</Label>
        <Select value={form.target} onValueChange={(v) => onChange(retarget(form, v, choosable))}>
          <SelectTrigger id={`${idPrefix}-visit`} aria-label="Visit">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={DAY_VISIT}>{dayLabel}</SelectItem>
            {choosable.map((v) => (
              <SelectItem key={v.id} value={v.id}>
                {visitLabel(v)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-date`}>Date</Label>
        <Input
          id={`${idPrefix}-date`}
          type="date"
          value={form.date}
          onChange={(e) => onChange({ ...form, date: e.target.value })}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idPrefix}-time`}>Time</Label>
        <Input
          id={`${idPrefix}-time`}
          type="time"
          value={form.time}
          onChange={(e) => onChange({ ...form, time: e.target.value })}
        />
      </div>
    </div>
  );
}

function FormFooter({ onCancel, saving, error, submitLabel }: { onCancel: () => void; saving: boolean; error: string | null; submitLabel: string }) {
  return (
    <>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? "Saving..." : submitLabel}
        </Button>
      </div>
    </>
  );
}

/** A number field's unit label (vitals with one unit; heights, weights, temperatures use MeasureEntryField). */
function UnitSelect({
  id,
  value,
  units,
  onChange,
  label,
}: {
  id: string;
  value: string;
  units: readonly { ucum: string; label: string }[];
  onChange: (ucum: string) => void;
  label: string;
}) {
  if (units.length < 2) {
    return <span className="w-16 shrink-0 text-sm text-muted-foreground">{units[0]?.label}</span>;
  }
  return (
    <div className="w-20 shrink-0">
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} aria-label={t("{name} unit", { name: label })}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {units.map((u) => (
            <SelectItem key={u.ucum} value={u.ucum}>
              {u.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const SINGLE_VITALS = [
  "temperature",
  "heart_rate",
  "respiratory_rate",
  "oxygen_saturation",
  "height",
  "weight",
] as const;

export function VitalsFormView({
  form,
  onChange,
  onSubmit,
  ...common
}: CommonProps & {
  form: MeasureForm<VitalsDraft>;
  onChange: (form: MeasureForm<VitalsDraft>) => void;
  onSubmit: () => void;
}) {
  const { draft } = form;
  const setDraft = (next: VitalsDraft) => onChange({ ...form, draft: next });
  const bmi = draftBmi(draft);
  const warnings = vitalsWarnings(draft);
  const bp = VITAL_SIGNS.blood_pressure;

  return (
    <form
      aria-label="Add vitals"
      className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h4 className="font-semibold">Add vitals</h4>
      <TargetAndTime form={form} onChange={onChange} choosable={common.choosable} dayVisit={common.dayVisit} idPrefix="vitals" />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {SINGLE_VITALS.slice(0, 3).map((key) => (
          <VitalField key={key} vkey={key} draft={draft} setDraft={setDraft} />
        ))}
        <div className="flex flex-col gap-1">
          <Label htmlFor="vitals-systolic">{shown(bp.label)}</Label>
          <ClinicalRow className="flex items-center gap-2">
            <div className="w-24">
              <Input
                id="vitals-systolic"
                inputMode="decimal"
                placeholder="Systolic"
                aria-label="Systolic"
                value={draft.systolic}
                onChange={(e) => setDraft({ ...draft, systolic: e.target.value })}
              />
            </div>
            <span className="text-muted-foreground">/</span>
            <div className="w-24">
              <Input
                id="vitals-diastolic"
                inputMode="decimal"
                placeholder="Diastolic"
                aria-label="Diastolic"
                value={draft.diastolic}
                onChange={(e) => setDraft({ ...draft, diastolic: e.target.value })}
              />
            </div>
            <span className="text-sm text-muted-foreground">mmHg</span>
          </ClinicalRow>
        </div>
        {SINGLE_VITALS.slice(3).map((key) => (
          <VitalField key={key} vkey={key} draft={draft} setDraft={setDraft} />
        ))}
        <div className="flex flex-col gap-1">
          <span className="text-sm font-medium">BMI</span>
          <span className="flex h-9 items-center text-sm" aria-live="polite">
            {bmi != null ? (
              <>
                <span className="font-medium">
                  <Clinical>{`${formatNumber(bmi)} kg/m²`}</Clinical>
                </span>
                <span className="ml-2 text-muted-foreground">worked out from height and weight</span>
              </>
            ) : (
              <span className="text-muted-foreground">Shown when height and weight are entered</span>
            )}
          </span>
        </div>
      </div>

      {warnings.length > 0 && (
        <p className="flex items-center gap-2 text-sm text-amber-600">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
          {t("Outside the usual range: {names}. Check the value and unit; you can still save.", { names: warnings.map((w) => shown(w)).join(", ") })}
        </p>
      )}

      <FormFooter onCancel={common.onCancel} saving={common.saving} error={common.error} submitLabel="Save vitals" />
    </form>
  );
}

function VitalField({
  vkey,
  draft,
  setDraft,
}: {
  vkey: (typeof SINGLE_VITALS)[number];
  draft: VitalsDraft;
  setDraft: (d: VitalsDraft) => void;
}) {
  const def = VITAL_SIGNS[vkey];
  const field = draft.fields[vkey];
  const set = (patch: Partial<typeof field>) =>
    setDraft({ ...draft, fields: { ...draft.fields, [vkey]: { ...field, ...patch } } });
  const id = `vitals-${vkey}`;
  if (isMeasureVital(vkey)) {
    // Starts in the viewer's units; the toggle converts what was typed (Q74).
    return (
      <div className="flex flex-col gap-1">
        <Label htmlFor={id}>{shown(def.label)}</Label>
        <MeasureEntryField
          id={id}
          label={shown(def.label)}
          kind={vkey}
          entry={field}
          onChange={(next) => setDraft({ ...draft, fields: { ...draft.fields, [vkey]: next } })}
        />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{shown(def.label)}</Label>
      <ClinicalRow className="flex items-center gap-2">
        <div className="w-28">
          <Input id={id} inputMode="decimal" value={field.value} onChange={(e) => set({ value: e.target.value })} />
        </div>
        <UnitSelect id={`${id}-unit`} value={field.unit} units={def.units} onChange={(unit) => set({ unit })} label={shown(def.label)} />
      </ClinicalRow>
    </div>
  );
}

export function LabsFormView({
  form,
  onChange,
  onSubmit,
  ...common
}: CommonProps & {
  form: MeasureForm<LabsDraft>;
  onChange: (form: MeasureForm<LabsDraft>) => void;
  onSubmit: () => void;
}) {
  const { draft } = form;
  const setDraft = (next: LabsDraft) => onChange({ ...form, draft: next });

  return (
    <form
      aria-label="Add lab results"
      className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h4 className="font-semibold">Add lab results</h4>
      <TargetAndTime form={form} onChange={onChange} choosable={common.choosable} dayVisit={common.dayVisit} idPrefix="labs" />

      <div className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
        {PRE_OP_LABS.map((lab) => {
          const id = `lab-${lab.key}`;
          return (
            <div key={lab.key} className="flex flex-col gap-1">
              <Label htmlFor={id}>{shown(lab.label)}</Label>
              <ClinicalRow className="flex items-center gap-2">
                <div className={lab.valueKind === "text" ? "min-w-0 flex-1" : "w-28"}>
                  <Input
                    id={id}
                    inputMode={lab.valueKind === "quantity" ? "decimal" : undefined}
                    placeholder={lab.valueKind === "text" ? "Result" : undefined}
                    value={draft.values[lab.key] ?? ""}
                    onChange={(e) => setDraft({ ...draft, values: { ...draft.values, [lab.key]: e.target.value } })}
                  />
                </div>
                {lab.valueKind === "quantity" && (
                  <>
                    <span className="w-16 shrink-0 text-sm text-muted-foreground">{unitLabel(lab.unit)}</span>
                    <div className="w-28">
                      <Input
                        aria-label={t("{name} reference range", { name: shown(lab.label) })}
                        placeholder="Range"
                        value={draft.ranges[lab.key] ?? ""}
                        onChange={(e) => setDraft({ ...draft, ranges: { ...draft.ranges, [lab.key]: e.target.value } })}
                      />
                    </div>
                  </>
                )}
              </ClinicalRow>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Other tests</span>
        {draft.other.map((row, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <div className="min-w-[10rem] flex-1">
              <Input
                aria-label={t("Other test {number} name", { number: i + 1 })}
                placeholder="Test name"
                value={row.name}
                onChange={(e) => {
                  const other = [...draft.other];
                  other[i] = { ...row, name: e.target.value };
                  setDraft({ ...draft, other });
                }}
              />
            </div>
            <div className="w-32">
              <Input
                aria-label={t("Other test {number} result", { number: i + 1 })}
                placeholder="Result"
                value={row.value}
                onChange={(e) => {
                  const other = [...draft.other];
                  other[i] = { ...row, value: e.target.value };
                  setDraft({ ...draft, other });
                }}
              />
            </div>
            <div className="w-24">
              <Input
                aria-label={t("Other test {number} unit", { number: i + 1 })}
                placeholder="Unit"
                value={row.unit}
                onChange={(e) => {
                  const other = [...draft.other];
                  other[i] = { ...row, unit: e.target.value };
                  setDraft({ ...draft, other });
                }}
              />
            </div>
            {draft.other.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("Remove other test {number}", { number: i + 1 })}
                onClick={() => setDraft({ ...draft, other: draft.other.filter((_, j) => j !== i) })}
              >
                <X className="h-4 w-4" aria-hidden />
              </Button>
            )}
          </div>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-start"
          disabled={!draft.other[draft.other.length - 1]?.name.trim()}
          onClick={() => setDraft({ ...draft, other: [...draft.other, { name: "", value: "", unit: "" }] })}
        >
          <Plus className="mr-1 h-3.5 w-3.5" aria-hidden />
          Add another test
        </Button>
      </div>

      <FormFooter onCancel={common.onCancel} saving={common.saving} error={common.error} submitLabel="Save results" />
    </form>
  );
}
