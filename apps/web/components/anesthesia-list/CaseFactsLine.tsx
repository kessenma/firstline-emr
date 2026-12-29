// apps/web/components/anesthesia-list/CaseFactsLine.tsx
// The line under a running or recovering case on the Theatre list and My cases: what the
// anesthesia record says of the case right now, for someone who may open that record.
//
// The words come from listFactsLine (@firstline/shared/anesthesia), shared with the phone.
// Plain text in one style: no colour, icon, order or mark depends on a value, and the last
// round is one piece with its time and its age. A case without facts renders nothing, so its
// row is as it was.
"use client";

import React from "react";
import { listFactsLine, type CaseListFacts } from "@firstline/shared/anesthesia";
import { BetaNoteLine } from "@/components/patient-chart/anesthesia/BetaBadge";
import type { CaseFacts } from "./useCaseFacts";

export function CaseFactsLine({ entry, readAtMs, clock }: { entry: CaseListFacts; readAtMs: number; clock?: (iso: string) => string }) {
  const parts = listFactsLine({ entry, readAtMs, clock });
  if (parts.length === 0) return null;
  return (
    <span data-anesthesia-facts className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5 text-caption text-muted-foreground">
      {parts.map((part, i) => (
        <span key={part.key} data-fact={part.key}>
          {i > 0 && <span aria-hidden>{" · "}</span>}
          {part.text}
        </span>
      ))}
    </span>
  );
}

/** The line of one case, or nothing when the viewer has no facts for it. */
export function caseFactsLine(facts: CaseFacts, caseId: string): React.ReactNode {
  const entry = facts.byCase.get(caseId);
  return entry ? <CaseFactsLine entry={entry} readAtMs={facts.readAtMs} /> : undefined;
}

/** Under the list's title, while any row shows the line: the anesthesia record's Beta sentence. */
export function CaseFactsNote({ facts, shown }: { facts: CaseFacts; shown: ReadonlyArray<{ id: string }> }) {
  if (!shown.some((c) => facts.byCase.has(c.id))) return null;
  return <BetaNoteLine />;
}
