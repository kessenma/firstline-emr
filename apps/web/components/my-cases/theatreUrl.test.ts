// The Theatre list's address as the one source of mission, day and view, and what the mission
// button may change.
import { describe, expect, test } from "bun:test";
import { missionFromPicker, readTheatreUrl, shownMission, theatreHref } from "./theatreUrl";
import { missionOfToday } from "./useCaseData";

const A = "a7c43f81-0000-4000-8000-000000000001";
const B = "a32d710e-0000-4000-8000-000000000002";
const missions = [{ id: A }, { id: B }];
const q = (s: string) => new URLSearchParams(s);

describe("theatre list address", () => {
  test("reads mission, day and view; ignores what it doesn't know", () => {
    expect(readTheatreUrl(q(`mission=${A}&day=2027-01-27&view=week`))).toEqual({ mission: A, day: "2027-01-27", view: "week" });
    expect(readTheatreUrl(q("day=2027-02-30&view=year"))).toEqual({ mission: null, day: null, view: null });
    expect(readTheatreUrl(null)).toEqual({ mission: null, day: null, view: null });
  });

  test("writes back what it read (no drift between the address and the page)", () => {
    for (const s of [`mission=${A}&day=2027-01-27&view=mission`, `mission=org&view=day`, `day=2026-12-29`, ""]) {
      const once = theatreHref(readTheatreUrl(q(s)));
      expect(theatreHref(readTheatreUrl(q(once.split("?")[1] ?? "")))).toBe(once);
    }
    expect(theatreHref({ mission: B, day: null, view: "mission" })).toBe(`/theatre-list?mission=${B}&view=mission`);
  });

  test("the address's mission wins over the stored pick, without storing it", () => {
    // The crash: stored A ("Whole mission" open on it), then a link to B.
    expect(shownMission(readTheatreUrl(q(`mission=${B}`)), missions, A)).toBe(B);
    expect(shownMission(readTheatreUrl(q("mission=org")), missions, A)).toBeNull();
    expect(shownMission(readTheatreUrl(q("mission=not-mine")), missions, A)).toBe(A);
    expect(shownMission(readTheatreUrl(q("")), missions, A)).toBe(A);
  });

  test("the mission button never takes the hidden select's empty answer as a pick", () => {
    expect(missionFromPicker("", missions, "__all")).toBeUndefined();
    expect(missionFromPicker("gone", missions, "__all")).toBeUndefined();
    expect(missionFromPicker("__all", missions, "__all")).toBeNull();
    expect(missionFromPicker(B, missions, "__all")).toBe(B);
  });

  test("a button answering a value it has no option for settles at once", () => {
    // Radix's hidden select answers "" for a value without an option. With the old handler
    // ("" taken as a pick) the shown mission changed on its own; now it stays put.
    let shown: string | null = B;
    let changes = 0;
    const native = (value: string) => (missions.some((m) => m.id === value) ? value : "");
    for (let i = 0; i < 60; i++) {
      const answer = native(i % 2 ? "__all" : "loading");
      const id = missionFromPicker(answer, missions, "__all");
      if (id !== undefined && id !== shown) {
        shown = id;
        changes += 1;
      }
    }
    expect(changes).toBe(0);
    expect(shown).toBe(B);
  });
});

describe("My cases' mission", () => {
  test("the one mission of today's cases, else none", () => {
    const c = (missionId: string | null, cancelledAt: string | null = null) => ({ missionId, cancelledAt });
    expect(missionOfToday([c(A), c(A)], missions)).toBe(A);
    expect(missionOfToday([c(A), c(B)], missions)).toBeNull();
    expect(missionOfToday([c(A, "x"), c(B)], missions)).toBe(B);
    expect(missionOfToday([c("other")], missions)).toBeNull();
    expect(missionOfToday([], missions)).toBeNull();
  });
});
