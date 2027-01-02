// lib/anesthesia/ordersOfMissionShape.ts
// The link between a mission's Drugs page and the admin's medication orders
// (docs/features/anesthesia/drugs-on-a-mission, D4; phase DR6): the names of the addresses, and
// the ONE way a medicine's typed name is set beside the mission's drugs sheet.
//
// No database and no session here, so the page and the server read the same file.
//
// A name matches a sheet row when it is the same text, letter for letter, capitals included.
// Only the spaces before and after are left out, as they are when the name is stored on the
// sheet. Another spelling, a name inside a longer text, a strength typed into the name: no
// match, and nothing is guessed. What a match carries is the row's name, its strength as typed
// and what was said about "on site" (yes, no, not known). It never carries a number of the
// sheet: an order's quantity is typed text, and the two are not set against each other.
import { isUuid } from "@firstline/shared/anesthesia";

/** The admin section of the medication orders, as the dashboard's address names it. */
export const MED_ORDERS_SECTION = "medical-orders";

/** The mission in the dashboard's address: /admin?section=medical-orders&mission=<id>. */
export const ORDERS_MISSION_IN_ADDRESS = "mission";

/** The mission in the route's query: GET /api/admin/GET/med-orders?missionId=<id>. */
export const ORDERS_MISSION_QUERY = "missionId";

/** The admin's medication orders, opened on one mission's orders. */
export function medOrdersOfMissionPath(missionId: string): string {
  return `/admin?section=${MED_ORDERS_SECTION}&${ORDERS_MISSION_IN_ADDRESS}=${encodeURIComponent(missionId)}`;
}

/** The mission an address asks for (`location.search`), or null: none named, or a text that is no id. */
export function missionInAddress(search: string): string | null {
  const asked = new URLSearchParams(search).get(ORDERS_MISSION_IN_ADDRESS);
  return isUuid(asked) ? asked.toLowerCase() : null;
}

/** What the orders' column reads of a sheet row. The row's numbers are not part of it. */
export interface SheetHintRow {
  id: string;
  name: string;
  /** As typed on the sheet; null for a row without one. */
  strength: string | null;
  onSite: "yes" | "no" | "not_known";
}

/** A sheet row as the column keeps it: the four fields above and nothing else of the row. */
export function hintRowOf(row: SheetHintRow): SheetHintRow {
  return { id: row.id, name: row.name, strength: row.strength, onSite: row.onSite };
}

/**
 * The sheet rows whose name is exactly the typed name, in the order the sheet came in. A drug
 * kept in two strengths is two rows, so it can be two lines. Empty when nothing is the same.
 */
export function sheetRowsNamed(typed: unknown, rows: readonly SheetHintRow[]): SheetHintRow[] {
  if (typeof typed !== "string") return [];
  const name = typed.trim();
  if (name === "") return [];
  return rows.filter((row) => row.name.trim() === name);
}
