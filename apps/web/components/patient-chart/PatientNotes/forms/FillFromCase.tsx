// Docs: https://docs.firstline.care/clinicians/notes/
// apps/web/components/patient-chart/PatientNotes/forms/FillFromCase.tsx
// "Fill from the case" in a procedure note: writes what the anesthesia record of one case says
// into the note's own fields, as plain text the surgeon then edits.
//
//   Procedure Name  the operation, only when the field is empty
//   Notes           a block of lines (day and charted times, technique, ASA class, the people
//                   by name, blood loss and fluids in), under what is already there, once
//
// The note keeps no link to the case and gets no new key: a later entry on the record never
// changes a note. No dose is written. The rules are in @firstline/shared/anesthesia (facts.ts:
// procedureNoteFill, fillNoteFromCase).
//
// The button shows only when the patient has a case that has started, and only while the
// anesthesia record (a beta feature) is switched on. The procedure note itself is not a beta
// feature: the Beta mark stands beside this button and nowhere else on the form.
"use client";

import React, { useEffect, useState } from "react";
import {
  caseChoiceLabel,
  caseDay,
  fillNoteFromCase,
  noteHasCaseLines,
  procedureNoteFill,
  startedCases,
  type NoteFillTarget,
  type SurgicalCaseRow,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { useOrg } from "@/components/org/OrgProvider";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { fetchAssessments, fetchCaseRecord, fetchCases } from "@/components/patient-chart/anesthesia/anesthesiaApi";
import { BetaBadge } from "@/components/patient-chart/anesthesia/BetaBadge";

export const FILL_BUTTON = "Fill from the case";
export const FILL_PICK = "Which case?";
export const FILL_KEEPS_NO_LINK = "Read it over and edit it like any text. The note keeps no link to the case.";
export const FILL_AGAIN = "Add them again";
export const FILL_LEAVE = "Leave the note as it is";
export const FILL_FAILED = "The case could not be read. Nothing in the note was changed.";

export const fillDoneMessage = (day: string, nameFilled: boolean) =>
  nameFilled
    ? `Procedure Name and Notes filled from the case of ${day}.`
    : `Notes filled from the case of ${day}. Procedure Name was left as it is.`;
export const fillAskMessage = (day: string) => `The Notes already have lines from the case of ${day}. Nothing was added.`;

export interface FillChoice {
  id: string;
  label: string;
}

export interface FillFromCaseViewProps {
  /** The cases that have started, newest first. None: nothing is drawn. */
  choices: readonly FillChoice[];
  /** The pick list is open (only with several cases). */
  picking: boolean;
  busy: boolean;
  /** The day of the case whose lines the Notes already hold: the question is shown. */
  askingDay: string | null;
  /** What the last fill did. */
  done: string | null;
  failed: boolean;
  onTap: () => void;
  onPick: (caseId: string) => void;
  onAgain: () => void;
  onLeave: () => void;
}

/** What is drawn. No state of its own. */
export function FillFromCaseView({ choices, picking, busy, askingDay, done, failed, onTap, onPick, onAgain, onLeave }: FillFromCaseViewProps) {
  if (choices.length === 0) return null;
  return (
    <div className="mt-4 flex flex-col gap-2 rounded-lg border border-border bg-muted/50 p-3" data-fill-from-case>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" intent="outline" size="sm" onClick={onTap} loading={busy} aria-expanded={choices.length > 1 ? picking : undefined}>
          {FILL_BUTTON}
        </Button>
        <BetaBadge />
      </div>

      {picking && choices.length > 1 && (
        <div className="flex flex-col gap-2" data-fill-pick>
          <Text role="label" tone="default">
            {FILL_PICK}
          </Text>
          <div className="flex flex-col items-start gap-2">
            {choices.map((c) => (
              <Button key={c.id} type="button" intent="ghost" size="sm" onClick={() => onPick(c.id)} disabled={busy} data-fill-choice={c.id}>
                {c.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {askingDay !== null && (
        <div className="flex flex-col gap-2" data-fill-ask>
          <Text role="body" tone="default" ariaRole="status">
            {fillAskMessage(askingDay)}
          </Text>
          <div className="flex flex-wrap gap-2">
            <Button type="button" intent="outline" size="sm" onClick={onAgain} disabled={busy}>
              {FILL_AGAIN}
            </Button>
            <Button type="button" intent="ghost" size="sm" onClick={onLeave} disabled={busy}>
              {FILL_LEAVE}
            </Button>
          </div>
        </div>
      )}

      {done !== null && (
        <Text role="body" tone="default" ariaRole="status" data-fill-done>
          {`${done} ${FILL_KEEPS_NO_LINK}`}
        </Text>
      )}
      {failed && (
        <Text role="body" tone="default" ariaRole="alert" data-fill-failed>
          {FILL_FAILED}
        </Text>
      )}
    </div>
  );
}

export interface FillFromCaseProps {
  patientId: string;
  /** The note's two fields as they are now. */
  note: NoteFillTarget;
  /** The form's own setter: field name, new text. */
  onChange: (name: string, value: string) => void;
}

/** Mounted in the procedure note's form. Absent while the beta feature is off. */
export function FillFromCase({ patientId, note, onChange }: FillFromCaseProps) {
  const on = (useOrg().betaFeatures ?? []).includes(ANESTHESIA_RECORD_FEATURE);
  const [cases, setCases] = useState<SurgicalCaseRow[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<{ caseId: string; day: string } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!on || !patientId) return;
    let stale = false;
    fetchCases(patientId)
      .then((res) => {
        if (!stale) setCases(startedCases(res.cases));
      })
      // A chart with no readable record simply has no button.
      .catch(() => {
        if (!stale) setCases([]);
      });
    return () => {
      stale = true;
    };
  }, [on, patientId]);

  if (!on) return null;

  const fill = async (caseId: string, again: boolean) => {
    setBusy(true);
    setFailed(false);
    setDone(null);
    setAsking(null);
    try {
      const [response, assessments] = await Promise.all([fetchCaseRecord(caseId), fetchAssessments(patientId)]);
      const text = procedureNoteFill({ response, patientAssessments: assessments.entries });
      const day = caseDay(response.case);
      if (!again && noteHasCaseLines(note.notes, text)) {
        setAsking({ caseId, day });
        return;
      }
      const result = fillNoteFromCase(note, text, { again });
      if (result.nameFilled) onChange("procedureName", result.procedureName);
      if (result.notesAdded) onChange("notes", result.notes);
      setDone(fillDoneMessage(day, result.nameFilled));
      setPicking(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FillFromCaseView
      choices={cases.map((c) => ({ id: c.id, label: caseChoiceLabel(c) }))}
      picking={picking}
      busy={busy}
      askingDay={asking?.day ?? null}
      done={done}
      failed={failed}
      onTap={() => {
        if (cases.length === 1) void fill(cases[0].id, false);
        else setPicking((open) => !open);
      }}
      onPick={(caseId) => void fill(caseId, false)}
      onAgain={() => {
        if (asking) void fill(asking.caseId, true);
      }}
      onLeave={() => setAsking(null)}
    />
  );
}

export default FillFromCase;
