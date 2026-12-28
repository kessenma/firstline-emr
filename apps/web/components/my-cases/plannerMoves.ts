// apps/web/components/my-cases/plannerMoves.ts
//
// Two click savers of the Theatre list (next.md §3), as pure changes the page writes into the
// draft (or live, when the mission plans live):
// - Select several in the Waiting pool → put them on one day and room, after what is there.
// - Move what didn't happen to tomorrow: the day's unstarted cases go to the top of tomorrow,
//   room by room, in their order; tomorrow's cases in those rooms move down.

import type { CaseListItem } from "@firstline/shared/my-cases";
import { byListOrder, NO_ROOM } from "./caseListView";
import type { PlaceChange } from "./draftEdits";

type Placed = Pick<CaseListItem, "id" | "plannedOn" | "room" | "listPosition" | "createdAt" | "standby" | "cancelledAt" | "status">;

const roomKey = (r: string | null | undefined) => r?.trim() || NO_ROOM;

/** The next free places in a room's day: after the last case there (1 when empty). */
export function placesAfter(shown: readonly Placed[], day: string, room: string | null, count: number): number[] {
  const inRoom = shown.filter((c) => c.plannedOn === day && !c.standby && !c.cancelledAt && roomKey(c.room) === roomKey(room));
  const last = inRoom.reduce((m, c, i) => Math.max(m, c.listPosition ?? i + 1), 0);
  return Array.from({ length: count }, (_, i) => last + i + 1);
}

/** A case that didn't happen on its day: planned (not started), not cancelled. */
export const didNotHappen = (c: Placed): boolean => c.status === "planned" && !c.cancelledAt;

/**
 * Move the day's unstarted cases to tomorrow: each room's cases first in tomorrow's room, in
 * the order they had; tomorrow's cases of that room after them. Standby cases stay standby.
 * Returns only what changes.
 */
export function moveUnstartedToTomorrow(shown: readonly Placed[], day: string, tomorrow: string): PlaceChange[] {
  const moving = shown.filter((c) => c.plannedOn === day && didNotHappen(c));
  if (moving.length === 0) return [];
  const out: PlaceChange[] = [];
  const rooms = [...new Set(moving.filter((c) => !c.standby).map((c) => roomKey(c.room)))];
  for (const room of rooms) {
    const first = moving.filter((c) => !c.standby && roomKey(c.room) === room).sort(byListOrder);
    const after = shown.filter((c) => c.plannedOn === tomorrow && !c.standby && !c.cancelledAt && roomKey(c.room) === room).sort(byListOrder);
    [...first, ...after].forEach((c, i) => {
      const fields: PlaceChange["fields"] = {};
      if (c.plannedOn !== tomorrow) fields.plannedOn = tomorrow;
      if (c.listPosition !== i + 1) fields.listPosition = i + 1;
      if (Object.keys(fields).length) out.push({ caseId: c.id, fields });
    });
  }
  for (const c of moving.filter((x) => x.standby)) out.push({ caseId: c.id, fields: { plannedOn: tomorrow } });
  return out;
}
