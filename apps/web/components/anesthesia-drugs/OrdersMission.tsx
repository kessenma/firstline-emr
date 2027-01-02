// apps/web/components/anesthesia-drugs/OrdersMission.tsx
//
// The link from the admin's medication orders to a mission's Drugs page (docs/features/
// anesthesia/drugs-on-a-mission, D4; phase DR6). Three small parts, mounted by the orders view:
//
//   useOrdersMission   which mission the admin picked (or the address named), the missions to
//                      pick from, and what that mission's drugs sheet says, row by row.
//   OrdersMissionBar   the mission filter, with the way back to the mission's Drugs page.
//   OrderSheetHint     under an order's medicine: what the sheet says about "on site" for a
//                      row of exactly that name.
//
// Who may read what is not decided here. The missions come from the admin's own missions
// route; the sheet comes from the sheet's own route, which asks the sheet's one rule
// (`sheetAccess`, lib/anesthesia/drugSheet.ts) on every request. When that route refuses, no
// line is drawn. The orders themselves are the orders route's answer.
//
// Nothing is worked out: a name is the same as a row's name or it is not
// (lib/anesthesia/ordersOfMissionShape.ts), the line carries the sheet's word and never a
// number of the sheet, and nothing is coloured. Nothing is fulfilled, validated or closed from
// here. While the anesthesia record is off (the modules seam) nothing is drawn and nothing is
// asked.
"use client";

import React, { useEffect, useId, useState } from "react";
import { t } from "@firstline/shared/i18n";
import { ANESTHESIA_RECORD_MODULE, useModule } from "@/components/modules/useModule";
import { BetaBadge } from "@/components/patient-chart/anesthesia/BetaBadge";
import { Text } from "@/components/ui/text";
import { hintRowOf, missionInAddress, sheetRowsNamed, type SheetHintRow } from "@/lib/anesthesia/ordersOfMissionShape";
import { DrugSheetLink } from "./DrugSheetLink";
import { loadSheet } from "./drugSheetApi";

/** The admin's own list of missions: the route the Missions section reads. */
export const ADMIN_MISSIONS_PATH = "/api/admin/GET/missions";

export interface OrdersMissionOption {
  id: string;
  name: string;
}

export interface OrdersMission {
  /** The anesthesia record is on: otherwise every part below is empty and draws nothing. */
  on: boolean;
  /** The mission the orders are narrowed to, or null for every order. */
  missionId: string | null;
  pick(missionId: string | null): void;
  missions: readonly OrdersMissionOption[];
  /** The picked mission's sheet, as far as the hint reads it. Empty until it is read, and when it may not be read. */
  rows: readonly SheetHintRow[];
}

const NO_ROWS: readonly SheetHintRow[] = [];

async function loadMissions(): Promise<OrdersMissionOption[]> {
  const response = await fetch(ADMIN_MISSIONS_PATH, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(String(response.status));
  const body = (await response.json()) as { missions?: Array<{ id?: unknown; name?: unknown }> };
  const missions: OrdersMissionOption[] = [];
  for (const m of body.missions ?? []) if (typeof m.id === "string" && typeof m.name === "string") missions.push({ id: m.id, name: m.name });
  return missions;
}

export function useOrdersMission(): OrdersMission {
  const on = useModule(ANESTHESIA_RECORD_MODULE);
  const [missionId, setMissionId] = useState<string | null>(null);
  const [missions, setMissions] = useState<readonly OrdersMissionOption[] | null>(null);
  const [sheet, setSheet] = useState<{ missionId: string; rows: readonly SheetHintRow[] } | null>(null);

  // A link from a mission's Drugs page names the mission in the address.
  useEffect(() => {
    if (on) setMissionId(missionInAddress(window.location.search));
  }, [on]);

  useEffect(() => {
    if (!on) return;
    let live = true;
    loadMissions()
      .then((list) => {
        if (live) setMissions(list);
      })
      .catch(() => {
        if (live) setMissions([]);
      });
    return () => {
      live = false;
    };
  }, [on]);

  // A mission the admin's list does not hold cannot be shown as picked: the filter is let go.
  const listed = missions === null || missionId === null || missions.some((m) => m.id === missionId);
  useEffect(() => {
    if (!listed) setMissionId(null);
  }, [listed]);

  useEffect(() => {
    if (!on || !missionId) return;
    let live = true;
    loadSheet(missionId)
      .then((answer) => {
        if (live) setSheet({ missionId, rows: answer.rows.map(hintRowOf) });
      })
      .catch(() => {
        // Refused, or not reached: no line is drawn.
        if (live) setSheet({ missionId, rows: NO_ROWS });
      });
    return () => {
      live = false;
    };
  }, [on, missionId]);

  const picked = on && listed ? missionId : null;
  return {
    on,
    missionId: picked,
    pick: setMissionId,
    missions: missions ?? [],
    // Only the sheet of the mission that is picked now: never the one picked before.
    rows: picked && sheet?.missionId === picked ? sheet.rows : NO_ROWS,
  };
}

const select = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground sm:w-72";

/** The filter above the orders. Nothing while the anesthesia record is off. */
export function OrdersMissionBar({ on, missionId, pick, missions }: Pick<OrdersMission, "on" | "missionId" | "pick" | "missions">) {
  const id = useId();
  if (!on) return null;
  return (
    <div className="mb-4 flex flex-col gap-2" data-orders-mission>
      <div className="flex flex-wrap items-end gap-3">
        <label htmlFor={id} className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
          <span>{t("Mission")}</span>
          <select id={id} className={select} value={missionId ?? ""} onChange={(e) => pick(e.target.value === "" ? null : e.target.value)} data-orders-mission-select>
            <option value="">{t("All missions")}</option>
            {missions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <DrugSheetLink missionId={missionId} show={missionId !== null} />
        <BetaBadge />
      </div>
      {missionId !== null && (
        <Text role="caption" tone="muted" data-orders-mission-sentence>
          {t("Only the orders of this mission's patients. Under a medicine, a line says what this mission's drugs sheet holds for exactly that name. Another spelling shows no line.")}
        </Text>
      )}
    </div>
  );
}

/** What the sheet says about one row, in words. The row's numbers are not part of it. */
export function sheetHintWords(row: SheetHintRow): string {
  const strength = row.strength?.trim() ? row.strength.trim() : null;
  if (row.onSite === "yes") return strength ? t("On this mission's sheet, {strength}: on site", { strength }) : t("On this mission's sheet: on site");
  if (row.onSite === "no") return strength ? t("On this mission's sheet, {strength}: not on site", { strength }) : t("On this mission's sheet: not on site");
  return strength ? t("On this mission's sheet, {strength}: not known", { strength }) : t("On this mission's sheet: not known");
}

/** Under a medicine of an order: one line for each sheet row of exactly that name. Nothing when there is none. */
export function OrderSheetHint({ name, rows }: { name: unknown; rows: readonly SheetHintRow[] }) {
  const on = useModule(ANESTHESIA_RECORD_MODULE);
  if (!on || rows.length === 0) return null;
  const named = sheetRowsNamed(name, rows);
  if (named.length === 0) return null;
  return (
    <>
      {named.map((row) => (
        <Text key={row.id} as="div" role="caption" tone="muted" className="break-words" data-order-sheet-hint={row.onSite}>
          {sheetHintWords(row)}
        </Text>
      ))}
    </>
  );
}
