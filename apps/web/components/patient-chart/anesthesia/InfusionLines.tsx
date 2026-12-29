// Docs: https://docs.firstline.care/clinicians/anesthesia/after/
// apps/web/components/patient-chart/anesthesia/InfusionLines.tsx
// The drips of one case, read-only: each rate as typed with its time and how long it ran, the
// stop, and the total a person entered with whether they typed it or took the figure the
// charting screen showed.
//
// Nothing here works a total out, proposes one, converts a unit or rounds a rate, and no colour
// or order says anything about a rate. The words come from infusionLines() in
// @firstline/shared/anesthesia (webRound2.ts).
"use client";

import React from "react";
import { DRIP_TOTAL_KEY_LINE, type InfusionLine } from "@firstline/shared/anesthesia";

const label = "text-xs text-muted-foreground";

export function InfusionLines({ infusions }: { infusions: readonly InfusionLine[] }) {
  return (
    <div className="flex flex-col gap-3" data-case-infusions>
      {infusions.map((drip) => (
        <div key={drip.id} className="flex flex-col gap-1 rounded-md border border-border p-3" data-infusion={drip.id}>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-sm font-semibold text-foreground">{drip.drug}</span>
            {drip.detail && <span className={label}>{drip.detail}</span>}
          </div>
          {drip.startNote && <span className="text-sm text-foreground">{drip.startNote}</span>}
          {drip.rates.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm text-foreground">
                <thead>
                  <tr className="border-b border-border text-xs text-muted-foreground">
                    <th className="py-1 pr-3 font-medium">Time</th>
                    <th className="py-1 pr-3 font-medium">Rate, as typed</th>
                    <th className="py-1 pr-3 font-medium">Ran for</th>
                    <th className="py-1 font-medium">Charted by</th>
                  </tr>
                </thead>
                <tbody>
                  {drip.rates.map((r) => (
                    <tr key={r.id} className="border-b border-border last:border-b-0" data-infusion-rate={r.id}>
                      <td className="py-1 pr-3 tabular-nums">{r.time}</td>
                      <td className="py-1 pr-3">{`${r.what === "start" ? "Started at" : "Changed to"} ${r.rate}`}</td>
                      <td className="py-1 pr-3">{r.ranFor ?? "not ended in this record"}</td>
                      <td className="py-1">{r.by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <span className="text-sm text-foreground" data-infusion-stop>
            {drip.stopped}
          </span>
          {drip.stops.map((s) => (
            <span key={s.id} className="text-sm text-foreground" data-infusion-total>
              {`Total: ${s.total}${drip.stops.length > 1 ? ` (stop at ${s.time}, ${s.by})` : ` (${s.by})`}`}
            </span>
          ))}
        </div>
      ))}
      <p className={label}>{DRIP_TOTAL_KEY_LINE}</p>
    </div>
  );
}

export default InfusionLines;
