"use client";
// apps/web/components/demo/AddDemoPatients.tsx
//
// The demo's "Add demo patients" on the patient list (Kyle's DP1-DP5; it replaced "Send sample
// Arabic intake"): only for a demo visitor's own session (the profile's `demo.setup` key is there
// only then), surgical and telehealth alike. A language choice (Arabic, English, Mix; the server
// remembers the last one per visitor), the button, and one line that says what happens: what the
// button does and how many are left, "Adding 5 patients…", then the server's line (MedGemma is
// reading them), or that the pool is used up. After an add it refreshes the list at once and the
// MedGemma marks every 15 s for four minutes, so the suggestions and "Look first" show as they
// come. Words and answer readers: @firstline/shared/demo (addPatients.ts), the same as the phone's.
// Route and rules: GET/POST /api/demo/patients/add, lib/demo/addPatients.ts.

import { useEffect, useRef, useState } from "react";
import { UserPlus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ADD_DEMO_PATIENTS_COUNT,
  ADD_DEMO_PATIENTS_ROUTE,
  ADD_DEMO_PATIENTS_TEXT as T,
  canAddDemoPatients,
  DEMO_PATIENTS_CHOICES,
  demoPatientsLine,
  readAddDemoPatientsAnswer,
  readDemoPatientsState,
  stateAfterAnswer,
  type AddDemoPatientsPhase,
  type DemoPatientsState,
} from "@firstline/shared/demo";
import { Button } from "@/components/ui/button";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { useDemo } from "./useDemo";

const FOLLOW_MS = 15_000;
const FOLLOW_FOR_MS = 4 * 60_000;

export function AddDemoPatients({ onAdded }: { onAdded?: () => void }) {
  const demo = useDemo();
  const queryClient = useQueryClient();
  const own = !!demo && demo.setup !== undefined;
  const [state, setState] = useState<DemoPatientsState | null>(null);
  const [language, setLanguage] = useState<string | null>(null);
  const [phase, setPhase] = useState<AddDemoPatientsPhase>({ kind: "idle" });
  const follow = useRef<ReturnType<typeof setInterval> | null>(null);
  // Counts adds, so a read that started before one doesn't overwrite its newer numbers.
  const adds = useRef(0);
  // The visitor's answer (surgical or telehealth) changes the pool: read it again then.
  const setup = demo?.setup ?? null;

  useEffect(() => () => {
    if (follow.current) clearInterval(follow.current);
  }, []);

  useEffect(() => {
    if (!own) return;
    let live = true;
    const at = adds.current;
    void fetch(ADD_DEMO_PATIENTS_ROUTE, { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => (res.ok ? readDemoPatientsState(await res.json()) : null))
      .catch(() => null)
      .then((read) => {
        if (!live || !read || adds.current !== at) return;
        setState(read);
        setLanguage((l) => l ?? read.language);
      });
    return () => {
      live = false;
    };
  }, [own, setup]);

  // A visitor's own session only: `setup` is sent (null or an answer) for them alone.
  if (!own) return null;

  const add = async () => {
    if (!canAddDemoPatients(phase, state)) return;
    adds.current += 1;
    setPhase({ kind: "adding" });
    try {
      const res = await fetch(ADD_DEMO_PATIENTS_ROUTE, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(language ? { language } : {}), count: ADD_DEMO_PATIENTS_COUNT }),
      });
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      setState((before) => stateAfterAnswer(before, res.status, body));
      const answer = res.ok ? readAddDemoPatientsAnswer(body) : null;
      if (!answer) {
        const error = typeof body?.error === "string" && body.error.length <= 300 ? body.error : T.problem;
        setPhase({ kind: "error", text: error });
        return;
      }
      setLanguage(answer.language);
      setPhase({ kind: "done", text: answer.message || T.added(answer.patientIds.length, answer.medgemmaAsked, answer.kind) });
      onAdded?.();
      const started = Date.now();
      if (follow.current) clearInterval(follow.current);
      follow.current = setInterval(() => {
        void queryClient.invalidateQueries({ queryKey: ["medgemma"] });
        onAdded?.();
        if (Date.now() - started > FOLLOW_FOR_MS && follow.current) {
          clearInterval(follow.current);
          follow.current = null;
        }
      }, FOLLOW_MS);
    } catch {
      setPhase({ kind: "error", text: T.problem });
    }
  };

  const adding = phase.kind === "adding";
  return (
    <div
      className="mx-4 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border bg-muted/50 px-3 py-2 text-sm"
      data-demo-add-patients
    >
      <UserPlus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-60 text-muted-foreground" role="status" aria-live="polite" data-demo-add-patients-line>
        {demoPatientsLine(phase, state)}
      </span>
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          label={T.languageLabel}
          value={language ?? state?.language ?? null}
          onValueChange={(value) => setLanguage(value)}
          options={DEMO_PATIENTS_CHOICES.map((c) => ({ value: c.key, label: c.label, disabled: adding }))}
        />
        <Button
          type="button"
          intent="outline"
          size="sm"
          onClick={add}
          disabled={!canAddDemoPatients(phase, state)}
          loading={adding}
          aria-busy={adding}
          data-demo-add-patients-send
        >
          {T.button}
        </Button>
      </div>
    </div>
  );
}
