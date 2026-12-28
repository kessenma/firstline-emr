// Select several and Move what didn't happen to tomorrow (next.md §3): the changes they write.
import { describe, expect, test } from "bun:test";
import { didNotHappen, moveUnstartedToTomorrow, placesAfter } from "./plannerMoves";

const D = "2027-01-25";
const T = "2027-01-26";
type C = Parameters<typeof moveUnstartedToTomorrow>[0][number];
const c = (id: string, extra: Partial<C> = {}): C => ({
  id,
  plannedOn: D,
  room: "OR 1",
  listPosition: null,
  createdAt: `2027-01-01T00:00:0${id.length}Z`,
  standby: false,
  cancelledAt: null,
  status: "planned",
  ...extra,
});

describe("placesAfter", () => {
  test("after the last case in the room; 1, 2 … when empty", () => {
    const shown = [c("a", { listPosition: 1 }), c("b", { listPosition: 3 }), c("x", { room: "OR 2", listPosition: 7 })];
    expect(placesAfter(shown, D, "OR 1", 2)).toEqual([4, 5]);
    expect(placesAfter(shown, D, "OR 3", 3)).toEqual([1, 2, 3]);
    expect(placesAfter(shown, T, "OR 1", 1)).toEqual([1]);
  });
});

describe("moveUnstartedToTomorrow", () => {
  test("unstarted cases go first in tomorrow's room; tomorrow's move down", () => {
    const shown = [
      c("done", { listPosition: 1, status: "signed" }),
      c("late", { listPosition: 2 }),
      c("later", { listPosition: 3 }),
      c("gone", { listPosition: 4, cancelledAt: "2027-01-25T10:00:00Z" }),
      c("tom1", { plannedOn: T, listPosition: 1 }),
      c("sb", { standby: true }),
      c("other", { room: "OR 2", listPosition: 1, status: "running" }),
    ];
    expect(moveUnstartedToTomorrow(shown, D, T)).toEqual([
      { caseId: "late", fields: { plannedOn: T, listPosition: 1 } },
      { caseId: "later", fields: { plannedOn: T, listPosition: 2 } },
      { caseId: "tom1", fields: { listPosition: 3 } },
      { caseId: "sb", fields: { plannedOn: T } },
    ]);
  });

  test("nothing left on the day: no change", () => {
    expect(moveUnstartedToTomorrow([c("a", { status: "signed" })], D, T)).toEqual([]);
    expect(didNotHappen(c("a", { status: "running" }))).toBe(false);
  });
});
