"use client";
// apps/web/components/medgemma/MedGemmaButton.tsx
//
// A MedGemma button (docs/features/medgemma, D4, MG4). What it shows follows the server
// (`medgemma` of /api/server-info, useMedGemma):
// - nothing connected: greyed, "Needs MedGemma, an optional local model" and a link to the
//   docs page on what it does and what computer it needs;
// - the admin switched on Hide MedGemma buttons: nothing at all;
// - a model connected but this request not built yet (Suggest operation, Explain this plan):
//   greyed, "Not in this version of MedGemma yet".
// Requests that are built (the triage specialty suggestion) draw their own controls and ask
// medgemmaButtonState for the same answer.

import { useId } from "react";
import { Sparkles } from "lucide-react";
import {
  MEDGEMMA_LATER_LINE,
  MEDGEMMA_NEEDED_LINE,
  medgemmaButtonState,
  medgemmaDocsUrl,
  type MedGemmaButtonState,
} from "@firstline/shared/medgemma";
import { Button } from "@/components/ui/button";
import { useMedGemma } from "@/hooks/useMedGemma";
import { cn } from "@/lib/utils";

/** The greyed line with the docs link (or the "not in this version" line). */
export function MedGemmaGreyedLine({ id, later = false }: { id?: string; later?: boolean }) {
  return (
    <span id={id} className="text-caption text-muted-foreground">
      {`${later ? MEDGEMMA_LATER_LINE : MEDGEMMA_NEEDED_LINE} · `}
      <a href={medgemmaDocsUrl()} target="_blank" rel="noreferrer" className="text-caption text-foreground underline">
        What it does
      </a>
    </span>
  );
}

/** Pure view of a button of a request that is not built: greyed, or nothing. */
export function MedGemmaButtonView({ label, state, className }: { label: string; state: MedGemmaButtonState; className?: string }) {
  const id = useId();
  if (state === "hidden" || state === "off") return null;
  return (
    <div className={cn("flex flex-col items-start gap-1", className)} data-medgemma={state === "greyed" ? "off" : state}>
      <Button type="button" intent="outline" size="sm" disabled aria-describedby={id} leftIcon={<Sparkles className="h-4 w-4" aria-hidden />}>
        {label}
      </Button>
      <MedGemmaGreyedLine id={id} later={state !== "greyed"} />
    </div>
  );
}

export function MedGemmaButton({ label, className }: { label: string; className?: string }) {
  const { info, loaded } = useMedGemma();
  // Until the server answers, draw nothing rather than a button that may be hidden.
  if (!loaded) return null;
  return <MedGemmaButtonView label={label} className={className} state={medgemmaButtonState(info, null)} />;
}
