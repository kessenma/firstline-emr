// The look-first mark clears right after triage saves (docs/features/medgemma/telehealth.md,
// request (d)): the save asks for the flagged ids again (refreshLookFirst), and a row that already
// shows a priority or a specialty loses the mark before the answer comes (withoutTriaged).
import { describe, expect, test } from "bun:test";
import { LOOK_FIRST_KEY, refreshLookFirst, withoutTriaged } from "./useLookFirst";

describe("the look-first mark after a triage save", () => {
  test("the save asks for the flagged ids again, by their query key", async () => {
    const asked: unknown[] = [];
    await refreshLookFirst({
      invalidateQueries: async (filters: unknown) => {
        asked.push(filters);
      },
    } as never);
    expect(asked).toEqual([{ queryKey: LOOK_FIRST_KEY }]);
  });

  test("a row with a priority or a specialty is no longer marked; the others are", () => {
    const ids = new Set(["a", "b", "c", "d"]);
    const rows = [
      { id: "a", priority: "Urgent", specialties: [] },
      { id: "b", priority: "Not Selected", specialties: ["Cardiology"] },
      { id: "c", priority: "Not Selected", specialties: [] },
      { id: "d", priority: null, specialties: null },
      { id: "e", priority: "Urgent", specialties: [] },
    ];
    expect([...withoutTriaged(ids, rows)].sort()).toEqual(["c", "d"]);
  });

  test("nothing triaged, no rows or nothing flagged: the same set back", () => {
    const ids = new Set(["c"]);
    expect(withoutTriaged(ids, [{ id: "c", priority: "Not Selected", specialties: [] }])).toBe(ids);
    expect(withoutTriaged(ids, null)).toBe(ids);
    const none = new Set<string>();
    expect(withoutTriaged(none, [{ id: "c", priority: "Urgent" }])).toBe(none);
  });

  test("numeric ids match their string form", () => {
    expect([...withoutTriaged(new Set(["7", "8"]), [{ id: 7, priority: "Urgent" }])]).toEqual(["8"]);
  });
});
