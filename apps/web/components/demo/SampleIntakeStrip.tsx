"use client";
// apps/web/components/demo/SampleIntakeStrip.tsx
//
// The demo's "Send sample Arabic intake" on the patient dashboard (Gxza Health demo, ORG24): only
// for a demo visitor's own session (the profile's `demo.setup` key is there only then), with the
// line saying the patients are made up. After a send it refreshes the list at once and the
// MedGemma marks every 15 s for four minutes, so the suggestions and "Look first" show as they
// come. Route and rules: POST /api/demo/sample-intake, lib/demo/sampleIntake.ts.

import { useEffect, useRef, useState } from "react";
import { Languages } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { SAMPLE_INTAKE_ROUTE, SAMPLE_INTAKE_TEXT as T } from "@firstline/shared/demo";
import { Button } from "@/components/ui/button";
import { useDemo } from "./useDemo";

const FOLLOW_MS = 15_000;
const FOLLOW_FOR_MS = 4 * 60_000;

export function SampleIntakeStrip({ onSent }: { onSent?: () => void }) {
  const demo = useDemo();
  const queryClient = useQueryClient();
  const [state, setState] = useState<{ kind: "idle" | "sending" } | { kind: "done" | "error"; text: string }>({ kind: "idle" });
  const follow = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (follow.current) clearInterval(follow.current);
  }, []);

  // A visitor's own session only: `setup` is sent (null or an answer) for them alone.
  if (!demo || demo.setup === undefined) return null;

  const send = async () => {
    if (state.kind === "sending") return;
    setState({ kind: "sending" });
    try {
      const res = await fetch(SAMPLE_INTAKE_ROUTE, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" });
      const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setState({ kind: "error", text: body.error ?? "The sample intake could not be sent" });
        return;
      }
      setState({ kind: "done", text: body.message ?? T.sent(5, false) });
      onSent?.();
      const started = Date.now();
      if (follow.current) clearInterval(follow.current);
      follow.current = setInterval(() => {
        void queryClient.invalidateQueries({ queryKey: ["medgemma"] });
        onSent?.();
        if (Date.now() - started > FOLLOW_FOR_MS && follow.current) {
          clearInterval(follow.current);
          follow.current = null;
        }
      }, FOLLOW_MS);
    } catch {
      setState({ kind: "error", text: "The sample intake could not be sent" });
    }
  };

  return (
    <div
      className="mx-4 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-border bg-muted/50 px-3 py-2 text-sm"
      data-demo-sample-intake
    >
      <Languages className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-60 text-muted-foreground" role="status" aria-live="polite">
        {state.kind === "done" || state.kind === "error" ? state.text : T.note}
      </span>
      <Button
        type="button"
        intent="outline"
        size="sm"
        onClick={send}
        disabled={state.kind === "sending"}
        aria-busy={state.kind === "sending"}
        data-demo-sample-intake-send
      >
        {state.kind === "sending" ? T.sending : T.button}
      </Button>
    </div>
  );
}
