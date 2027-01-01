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
import { t } from "@firstline/shared/i18n";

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
            // On a narrow screen the last two columns go under the rate, so nothing is cut off or
            // scrolled out of sight.
            <table className="w-full table-fixed text-left text-sm text-foreground">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="w-16 py-1 pr-3 font-medium sm:w-[16%]">Time</th>
                  <th className="py-1 pr-3 font-medium sm:w-[36%]">Rate, as typed</th>
                  <th className="hidden w-[24%] py-1 pr-3 font-medium sm:table-cell">Ran for</th>
                  <th className="hidden w-[24%] py-1 font-medium sm:table-cell">Charted by</th>
                </tr>
              </thead>
              <tbody>
                {drip.rates.map((r) => {
                  const ranFor = r.ranFor ?? t("not ended in this record");
                  return (
                    <tr key={r.id} className="border-b border-border align-top last:border-b-0" data-infusion-rate={r.id}>
                      <td className="py-1 pr-3 tabular-nums">{r.time}</td>
                      <td className="py-1 pr-3">
                        {r.what === "start" ? t("Started at {rate}", { rate: r.rate }) : t("Changed to {rate}", { rate: r.rate })}
                        <span className={`block sm:hidden ${label}`} data-infusion-rate-narrow>
                          {r.ranFor ? `Ran for ${ranFor}` : ranFor}
                          {` · ${r.by}`}
                        </span>
                      </td>
                      <td className="hidden py-1 pr-3 sm:table-cell">{ranFor}</td>
                      <td className="hidden py-1 sm:table-cell">{r.by}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <span className="text-sm text-foreground" data-infusion-stop>
            {drip.stopped}
          </span>
          {drip.stops.map((s) => (
            <span key={s.id} className="text-sm text-foreground" data-infusion-total>
              {drip.stops.length >= 2 ? t("Total: {total} (stop at {time}, {by})", { total: s.total, time: s.time, by: s.by }) : t("Total: {total} ({by})", { total: s.total, by: s.by })}
            </span>
          ))}
        </div>
      ))}
      <p className={label}>{DRIP_TOTAL_KEY_LINE}</p>
    </div>
  );
}

export default InfusionLines;
