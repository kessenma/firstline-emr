// Docs: https://docs.firstline.care/clinicians/anesthesia/before/
// apps/web/components/patient-chart/anesthesia/AssessmentForm.tsx
// Before: the assessment as a form on the web chart, for a doctor (plan, Screens → Before).
// Allergies and weight are shown from the chart and never copied into the assessment. Saving
// makes a new assessment; a correction is a new one that replaces the one before it, which
// stays on the record, struck.
//
// The lists and every rule of the form live in @firstline/shared/anesthesia (webAssessment.ts).
// The form scores nothing and proposes nothing.
"use client";

import React, { useState } from "react";
import { Loader2 } from "lucide-react";
import { currentI18n, t } from "@firstline/shared/i18n";
import {
  AIRWAY_ITEMS,
  ASA_CLASS_OPTIONS,
  ASA_EMERGENCY_LABEL,
  DRAFT_LABEL,
  HISTORY_ITEMS,
  NOT_READY_LABEL,
  READY_LABEL,
  TECHNIQUES,
  assessmentDraftFrom,
  emptyAssessmentDraft,
  i18nFor,
  readAssessmentDraft,
  withHistoryAnswer,
  type AnesthesiaAssessmentRow,
  type AssessmentDraft,
  type PlusMinus,
} from "@firstline/shared/anesthesia";
import { Button } from "@/components/ui/button";
import { saveAssessment } from "./anesthesiaApi";
import { BetaBadge } from "./BetaBadge";

const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground";
const legend = "text-sm font-semibold text-foreground";
const group = "flex flex-col gap-2 rounded-lg border border-border p-3";

function Choice({
  name,
  value,
  label,
  checked,
  onPick,
}: {
  name: string;
  value: string;
  label: string;
  checked: boolean;
  onPick: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm ${
        checked ? "border-primary bg-primary/10 text-foreground" : "border-border bg-background text-foreground"
      }`}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onPick} className="h-4 w-4 shrink-0" />
      <span>{label}</span>
    </label>
  );
}

export interface AssessmentFormProps {
  patientId: string;
  /** The assessment being corrected, or null for a first one. */
  replaces: AnesthesiaAssessmentRow | null;
  weightLine: string;
  allergyLine: string;
  onSaved: (row: AnesthesiaAssessmentRow) => void;
  onCancel: () => void;
}

export function AssessmentForm({ patientId, replaces, weightLine, allergyLine, onSaved, onCancel }: AssessmentFormProps) {
  const [draft, setDraft] = useState<AssessmentDraft>(() => (replaces ? assessmentDraftFrom(replaces) : emptyAssessmentDraft()));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  // A message about what was missing goes away once the form changes; the next save checks again.
  const set = <K extends keyof AssessmentDraft>(key: K, value: AssessmentDraft[K]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    setErrors((e) => (e.length > 0 ? [] : e));
  };

  const submit = async () => {
    const read = readAssessmentDraft(draft, {
      id: crypto.randomUUID(),
      patientId,
      replaces: replaces?.id ?? null,
      caseId: replaces?.caseId ?? null,
      nowMs: Date.now(),
    });
    if (!read.ok) {
      setErrors(read.errors);
      return;
    }
    setSaving(true);
    setErrors([]);
    try {
      const saved = await saveAssessment(read.value);
      onSaved(saved.entry);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : "The assessment could not be saved."]);
    } finally {
      setSaving(false);
    }
  };

  // The lists keep their English text as the stored value; the reader's word is drawn beside it.
  const { word: recordWord, value: held } = i18nFor(currentI18n());
  const plusMinus = (key: string, answer: PlusMinus, sign: string, word: string) => {
    const on = draft.history[key] === answer;
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${word}`}
        onClick={() => set("history", withHistoryAnswer(draft.history, key, answer))}
        className={`h-8 w-10 rounded-md border text-base font-semibold ${
          on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground"
        }`}
      >
        {sign}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-4" data-assessment-form>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="text-lg font-semibold text-foreground">{replaces ? "Correct the assessment" : "New assessment"}</h4>
          <BetaBadge />
        </div>
        <p className="text-xs text-muted-foreground">
          {`${t("{draft}: the wording of these lists.", { draft: recordWord(DRAFT_LABEL) })} `}
          {replaces ? "Saving makes a new assessment. The one before it stays on the record, struck through." : ""}
        </p>
      </div>

      <div className={group} data-assessment-chart-facts>
        <span className={legend}>From the chart (shown here, not copied)</span>
        <span className="text-sm text-foreground">{t("Weight: {weight}", { weight: weightLine })}</span>
        <span className="text-sm text-foreground">{allergyLine}</span>
      </div>

      <fieldset className={group}>
        <legend className={legend}>ASA class</legend>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {ASA_CLASS_OPTIONS.map((o) => (
            <Choice
              key={o.value}
              name="asa-class"
              value={String(o.value)}
              label={`${held(o.numeral)}: ${recordWord(o.label)}`}
              checked={draft.asaClass === o.value}
              onPick={() => set("asaClass", o.value)}
            />
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" className="h-4 w-4" checked={draft.asaEmergency} onChange={(e) => set("asaEmergency", e.target.checked)} />
          <span>{recordWord(ASA_EMERGENCY_LABEL)}</span>
        </label>
      </fieldset>

      <fieldset className={group}>
        <legend className={legend}>Airway</legend>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {AIRWAY_ITEMS.map((item) => (
            <label key={item.key} className="flex flex-col gap-1 text-sm text-foreground">
              <span>{recordWord(item.label)}</span>
              <select
                className={field}
                value={draft.airway[item.key] ?? ""}
                onChange={(e) => {
                  const next = { ...draft.airway };
                  if (e.target.value) next[item.key] = e.target.value;
                  else delete next[item.key];
                  set("airway", next);
                }}
              >
                <option value="">Not recorded</option>
                {item.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {recordWord(o.label)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          <span>Anything else about the airway</span>
          <textarea className={field} rows={2} value={draft.airwayNote} onChange={(e) => set("airwayNote", e.target.value)} />
        </label>
      </fieldset>

      <fieldset className={group}>
        <legend className={legend}>Fasting</legend>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-foreground">
            <span>Last solid food</span>
            <input
              type="datetime-local"
              className={field}
              value={draft.lastSolidsAt}
              onChange={(e) => set("lastSolidsAt", e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-foreground">
            <span>Last clear fluid</span>
            <input
              type="datetime-local"
              className={field}
              value={draft.lastClearFluidsAt}
              onChange={(e) => set("lastClearFluidsAt", e.target.value)}
            />
          </label>
        </div>
      </fieldset>

      <fieldset className={group}>
        <legend className={legend}>History</legend>
        <p className="text-xs text-muted-foreground">+ for yes, − for no. Leave an item alone when it was not asked.</p>
        <div className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
          {HISTORY_ITEMS.map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-3" data-history-item={item.key}>
              <span className="text-sm text-foreground">{recordWord(item.label)}</span>
              <span className="flex shrink-0 gap-1">
                {plusMinus(item.key, "yes", "+", t("{item}: yes", { item: recordWord(item.label) }))}
                {plusMinus(item.key, "no", "−", t("{item}: no", { item: recordWord(item.label) }))}
              </span>
            </div>
          ))}
        </div>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          <span>Anything else in the history</span>
          <textarea className={field} rows={2} value={draft.historyNote} onChange={(e) => set("historyNote", e.target.value)} />
        </label>
      </fieldset>

      <fieldset className={group}>
        <legend className={legend}>Plan</legend>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm text-foreground">
            <span>Technique</span>
            <select className={field} value={draft.technique} onChange={(e) => set("technique", e.target.value)}>
              <option value="">Not decided</option>
              {TECHNIQUES.map((technique) => (
                <option key={technique} value={technique}>
                  {recordWord(technique)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm text-foreground">
            <span>More about the plan</span>
            <input type="text" className={field} value={draft.planNote} onChange={(e) => set("planNote", e.target.value)} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" className="h-4 w-4" checked={draft.consentNoted} onChange={(e) => set("consentNoted", e.target.checked)} />
          <span>Consent noted</span>
        </label>
        <label className="flex flex-col gap-1 text-sm text-foreground">
          <span>Note</span>
          <textarea className={field} rows={2} value={draft.note} onChange={(e) => set("note", e.target.value)} />
        </label>
      </fieldset>

      <fieldset className={group}>
        <legend className={legend}>Ready for anesthesia?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Choice name="ready" value="yes" label={recordWord(READY_LABEL)} checked={draft.ready} onPick={() => set("ready", true)} />
          <Choice name="ready" value="no" label={recordWord(NOT_READY_LABEL)} checked={!draft.ready} onPick={() => set("ready", false)} />
        </div>
        <p className="text-xs text-muted-foreground">Your name and the time are kept with it.</p>
      </fieldset>

      {errors.length > 0 && (
        <ul role="alert" className="flex flex-col gap-1 text-sm text-red-700 dark:text-red-400">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={submit} disabled={saving}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {replaces ? "Save the correction" : "Save the assessment"}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

export default AssessmentForm;
