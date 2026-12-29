// The Theatre list's "Maximum update depth exceeded" (fix/theatre-list-mission-loop): what
// loops, and what keeps the Radix Select triggers from turning a re-render into a crash.
import { describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { missionPickerState, NO_MISSION_LABEL } from "./ListControls";
import { pruneSelection } from "./PlannerAssistUI";

const A = "a7c43f81-0000-4000-8000-000000000001";
const B = "a32d710e-0000-4000-8000-000000000002";
const missions = [
  { id: A, name: "Amman", status: "active" },
  { id: B, name: "Irbid", status: "planned" },
] as unknown as Parameters<typeof missionPickerState>[0];

describe("Waiting selection settles in one pass", () => {
  test("nothing to drop gives back the same set, so no update is made", () => {
    // The root cause: an effect set this state from `waiting` after every render, and while
    // the list loaded `waiting` was a new empty array each time, so the page never settled.
    const chosen = new Set([A]);
    expect(pruneSelection(chosen, [{ id: A }, { id: B }])).toBe(chosen);
    const none = new Set<string>();
    expect(pruneSelection(none, [])).toBe(none);
    // Many renders with a fresh `waiting` each time: still the same set, every time.
    let cur: ReadonlySet<string> = chosen;
    for (let i = 0; i < 100; i++) cur = pruneSelection(cur, [{ id: A }]);
    expect(cur).toBe(chosen);
  });

  test("a patient who left the pool leaves the selection", () => {
    expect([...pruneSelection(new Set([A, B]), [{ id: B }])]).toEqual([B]);
  });
});

describe("mission button", () => {
  test("not shown until the missions and the shown mission are known", () => {
    expect(missionPickerState([], null, true)).toBeNull();
    expect(missionPickerState(missions, B, false)).toBeNull();
  });

  test("its value is always one of its options", () => {
    for (const id of [A, B, null, "not-mine"]) {
      const st = missionPickerState(missions, id, true)!;
      expect(st.options.map((o) => o.value)).toContain(st.value);
    }
    const none = missionPickerState(missions, null, true)!;
    expect(none.options[0]!.label).toBe(NO_MISSION_LABEL);
    expect(missionPickerState(missions, B, true)!.options.map((o) => o.label)).toEqual(["Amman", "Irbid"]);
  });
});

describe("Radix Select refs under React 19", () => {
  // Every Select trigger is an asChild Slot. Below 1.2.5 Slot made a new ref callback on each
  // render; React 19 detaches and re-attaches a changed ref, and these refs set state, so any
  // re-render storm became a crash. Fixed upstream (radix-ui/primitives PRs 3899 and 3967); the
  // web app's Radix packages are on releases with both, which these tests keep that way.
  const selectDir = dirname(createRequire(import.meta.url).resolve("@radix-ui/react-select/package.json"));
  const fromSelect = createRequire(join(selectDir, "package.json"));

  test("react-select uses Slot 1.2.5 or later", () => {
    const slot = JSON.parse(readFileSync(fromSelect.resolve("@radix-ui/react-slot/package.json"), "utf8")) as { version: string };
    const [maj, min, pat] = slot.version.split(".").map(Number);
    expect(maj! > 1 || (maj === 1 && (min! > 2 || (min === 2 && pat! >= 5)))).toBe(true);
  });

  test("react-select's item refs pass the state setters, not new arrows", () => {
    const src = readFileSync(join(selectDir, "dist", "index.mjs"), "utf8");
    expect(src).not.toContain("(node) => setItemTextNode(node)");
    expect(src).not.toContain("(node) => setContent(node)");
  });
});
