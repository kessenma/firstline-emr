"use client";
// apps/web/components/medgemma/TriageSuggestion.tsx
//
// MedGemma's line in the Specialty cell (docs/features/medgemma/triage-specialty.md, How it
// shows; telehealth.md, MGT7). Shown once the cell is editable (telehealth: after the priority;
// surgical: today's gate) and while the patient has no specialty:
//   Suggested: up to three names from the organization's list, a short reason for the first,
//              a Use button each ("Suggested, unsure, check the form" under the model's 90);
//   Needs a person: the form is too thin (no model call), or the model was not sure;
//   nothing yet: when the next batch runs, and Suggest now on a fast connection;
//   nothing connected: the greyed line with the docs link; the admin switch hides it all.
// Use fills the cell exactly as a manual pick (SpecialtyCell's handler): the status move, the
// notification and the No Clinicians Available check follow unchanged. Never a number.
import { useState } from "react";
import { Sparkles } from "lucide-react";
import {
  medgemmaButtonState,
  TRIAGE_SPECIALTY_WORDS as WORDS,
  type MedGemmaButtonState,
  type TriageSpecialtySuggestionView,
} from "@firstline/shared/medgemma";
import { Button } from "@/components/ui/button";
import { useMedGemma } from "@/hooks/useMedGemma";
import { MedGemmaGreyedLine } from "./MedGemmaButton";
import { suggestNow, useTriageSuggestion } from "./useTriageSuggestion";

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export interface TriageSuggestionViewProps {
  buttonState: MedGemmaButtonState;
  view: TriageSpecialtySuggestionView | undefined;
  /** The cell can be changed now (gate passed, the right person). */
  editable: boolean;
  hasSpecialty: boolean;
  /** Specialties with an approved clinician; others say "no clinician yet". Empty: unknown. */
  withClinicians: readonly string[];
  suggestNowOn: boolean;
  nextRunAt: string | null;
  busy: boolean;
  problem: string | null;
  onUse: (name: string) => void;
  onSuggestNow: () => void;
}

/** Pure view (tested with renderToStaticMarkup). */
export function TriageSuggestionView(p: TriageSuggestionViewProps) {
  if (p.buttonState === "hidden" || p.buttonState === "off" || p.buttonState === "later") return null;
  if (!p.editable || p.hasSpecialty) return null;
  if (p.buttonState === "greyed") {
    return (
      <div className="mt-1" data-medgemma-suggestion="greyed">
        <MedGemmaGreyedLine />
      </div>
    );
  }
  const v = p.view;
  if (!v) return null;
  if (v.state === "suggested") {
    const known = new Set(p.withClinicians.map((n) => n.toLowerCase()));
    return (
      <div className="mt-1 flex flex-col gap-1" data-medgemma-suggestion={v.unsure ? "unsure" : "suggested"}>
        <span className="flex items-center gap-1 text-caption text-muted-foreground">
          <Sparkles className="h-3 w-3" aria-hidden />
          {`${v.unsure ? WORDS.unsure : WORDS.suggested}:`}
        </span>
        <ul className="flex flex-col gap-1">
          {v.suggestions.map((name, i) => (
            <li key={name} className="flex items-start justify-between gap-2">
              <span className="text-caption text-foreground">
                {name}
                {i === 0 && v.reason ? <span className="text-muted-foreground">{` · "${v.reason}"`}</span> : null}
                {p.withClinicians.length > 0 && !known.has(name.toLowerCase()) ? (
                  <span className="text-muted-foreground">{` · ${WORDS.noClinician}`}</span>
                ) : null}
              </span>
              <Button
                type="button"
                intent="outline"
                size="sm"
                className="shrink-0"
                disabled={p.busy}
                aria-label={`${WORDS.use} ${name}`}
                onClick={() => p.onUse(name)}
              >
                {WORDS.use}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (v.state === "needs_person") {
    return (
      <p className="mt-1 text-caption text-muted-foreground" data-medgemma-suggestion="needs-person">
        {v.why === "too_thin" ? WORDS.needsPerson : WORDS.notSure}
      </p>
    );
  }
  return (
    <div className="mt-1 flex flex-col items-start gap-1" data-medgemma-suggestion="none">
      <span className="text-caption text-muted-foreground">{p.nextRunAt ? WORDS.suggestsAt(clock(p.nextRunAt)) : WORDS.waiting}</span>
      {p.suggestNowOn && (
        <Button type="button" intent="outline" size="sm" disabled={p.busy} loading={p.busy} onClick={p.onSuggestNow} leftIcon={<Sparkles className="h-3 w-3" aria-hidden />}>
          {WORDS.suggestNow}
        </Button>
      )}
      {p.problem && <span className="text-caption text-muted-foreground">{p.problem}</span>}
    </div>
  );
}

export function TriageSuggestion(props: {
  patientId: string;
  editable: boolean;
  hasSpecialty: boolean;
  withClinicians: readonly string[];
  busy: boolean;
  onUse: (name: string) => void;
}) {
  const { info } = useMedGemma();
  const buttonState = medgemmaButtonState(info, "triage_specialty");
  const wanted = buttonState === "on" && props.editable && !props.hasSpecialty;
  const { view, set } = useTriageSuggestion(props.patientId, wanted);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ask = async () => {
    setAsking(true);
    setProblem(null);
    try {
      set(await suggestNow(props.patientId));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "MedGemma did not answer");
    } finally {
      setAsking(false);
    }
  };
  return (
    <TriageSuggestionView
      buttonState={buttonState}
      view={view}
      editable={props.editable}
      hasSpecialty={props.hasSpecialty}
      withClinicians={props.withClinicians}
      suggestNowOn={info.suggestNow}
      nextRunAt={info.nextRunAt}
      busy={props.busy || asking}
      problem={problem}
      onUse={props.onUse}
      onSuggestNow={ask}
    />
  );
}
