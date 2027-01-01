// New signups' Select All button: ticks every loaded signup, a second press clears them.
import { describe, expect, test } from "bun:test";
import { allSelected, selectAllLabel, toggleAll } from "./selectAll";

describe("Select All on new signups", () => {
  const loaded = ["1", "2", "3"];

  test("ticks every loaded signup when some or none are ticked", () => {
    expect(toggleAll([], loaded)).toEqual(loaded);
    expect(toggleAll(["2"], loaded)).toEqual(loaded);
  });

  test("clears the ticks when all are ticked", () => {
    expect(toggleAll(["3", "1", "2"], loaded)).toEqual([]);
  });

  test("an empty list is never all selected", () => {
    expect(allSelected([], [])).toBe(false);
    expect(toggleAll([], [])).toEqual([]);
  });

  test("ticks left over from a row no longer loaded don't count as all", () => {
    expect(allSelected(["1", "2", "9"], loaded)).toBe(false);
    expect(allSelected(["1", "2", "3", "9"], loaded)).toBe(true);
  });

  test("the phone's words", () => {
    expect(selectAllLabel(false, 5)).toBe("Select All (5)");
    expect(selectAllLabel(true, 5)).toBe("Deselect All (5)");
  });
});
