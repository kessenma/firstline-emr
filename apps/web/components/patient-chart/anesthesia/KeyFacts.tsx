// Docs: https://docs.firstline.care/clinicians/anesthesia/during/
// apps/web/components/patient-chart/anesthesia/KeyFacts.tsx
// The assessment's key facts on one line, under the header of an open case and on the printed
// page: the ASA class as recorded, each airway finding that is not "normal" or "nothing to
// note", the tick "Airway expected to be difficult" when it was answered yes, and the history
// items answered yes.
//
// Read, never worked out: the words come from keyFacts() in @firstline/shared/anesthesia
// (facts.ts), which lists what a person recorded on the newest assessment that is not struck.
// No colour and no icon here says anything about a value.
"use client";

import React from "react";
import { keyFacts, type AnesthesiaAssessmentRow, type KeyFacts as KeyFactsOf } from "@firstline/shared/anesthesia";
import { Text } from "@/components/ui/text";

/** What stands before the line, on the screen and on paper. */
export const KEY_FACTS_LABEL = "Key facts from the assessment";

/** The facts of the assessment a case view shows (the same row its "Before" part draws). */
export function keyFactsOfView(assessment: AnesthesiaAssessmentRow | null): KeyFactsOf {
  return keyFacts(assessment ? [assessment] : []);
}

/** Under the case header on the chart. */
export function KeyFacts({ assessment }: { assessment: AnesthesiaAssessmentRow | null }) {
  const facts = keyFactsOfView(assessment);
  return (
    <div className="flex min-w-0 flex-col rounded-md border border-border bg-muted/50 px-3 py-2" data-key-facts>
      <Text role="caption" tone="muted">
        {KEY_FACTS_LABEL}
      </Text>
      <Text role="body" tone="default" className="break-words" data-key-facts-line>
        {facts.line}
      </Text>
    </div>
  );
}

/** The same line on the printed page, in the sheet's own inline styles. */
export function KeyFactsPrintLine({
  assessment,
  style,
  labelStyle,
}: {
  assessment: AnesthesiaAssessmentRow | null;
  style?: React.CSSProperties;
  labelStyle?: React.CSSProperties;
}) {
  const facts = keyFactsOfView(assessment);
  return (
    <div style={style} data-key-facts>
      <span style={labelStyle}>{`${KEY_FACTS_LABEL}: `}</span>
      <span data-key-facts-line>{facts.line}</span>
    </div>
  );
}

export default KeyFacts;
