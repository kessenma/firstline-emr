// apps/web/components/anesthesia-list/RequestLine.tsx
//
// One request for anesthesia as lines of plain words, for the Theatre list's queue and the
// chart's card. The words come from @firstline/shared/anesthesia (requestViews.ts), shared with
// the phone; a lead's label after a name comes from the labels file through LeadLabel.
//
// Nothing here is coloured, sorted or marked by urgency or by age: "now" and "not taken" are
// said in words. What was typed under Other is drawn as text.
"use client";

import { Clinical } from "@firstline/shared/i18n/react";
import React from "react";
import type { RequestLineWords } from "@firstline/shared/anesthesia";
import { LeadLabel } from "@/components/ui/lead-label";

const quiet = "flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-caption text-muted-foreground";

/** "Asked by … · 4 min ago", then who holds it or that nobody took it, then a planned case. */
export function RequestPeopleLines({ words }: { words: RequestLineWords }) {
  return (
    <>
      <p className={quiet} data-request-asked>
        <span>{words.askedBy}</span>
        <LeadLabel label={words.askedByLead} />
        {words.asked && <span>{`· ${words.asked}`}</span>}
      </p>
      {words.takenBy && (
        <p className={quiet} data-request-taken>
          <span className="text-foreground">{words.takenBy}</span>
          <LeadLabel label={words.takenByLead} />
          {words.taken && <span>{`· ${words.taken}`}</span>}
        </p>
      )}
      {words.notTaken && (
        <p className="text-caption text-foreground" data-request-not-taken>
          {words.notTaken}
        </p>
      )}
      {words.casePlanned && (
        <p className="text-caption text-muted-foreground" data-request-case-planned>
          {words.casePlanned}
        </p>
      )}
    </>
  );
}

/** "Z.M. #10023 · Nerve block · Now": all a queue line says of the patient and the request. */
export function RequestHeadLine({ words }: { words: RequestLineWords }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5" data-request-head>
      <span className="text-sm font-medium text-foreground">{words.initials}</span>
      {words.recordNumber && <span className="font-mono text-caption text-muted-foreground"><Clinical>{words.recordNumber}</Clinical></span>}
      <span className="min-w-0 break-words text-sm text-foreground">{words.reason}</span>
      <span className="text-sm text-muted-foreground">{words.when}</span>
    </p>
  );
}
