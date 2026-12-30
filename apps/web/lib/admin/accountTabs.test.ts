// The account-type tabs above Existing and Denied users: All, Clinicians, Triage with counts,
// the phone's words, and a clinician under either stored word lands in Clinicians.
import { describe, expect, test } from "bun:test";
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE } from "@firstline/shared/user";
import {
  ACCOUNT_TABS,
  accountTabLabel,
  countAccountTabs,
  countFromGroups,
  emptyAccountTabText,
  parseAccountTab,
  rowsOnAccountTab,
  storedWordFor,
} from "./accountTabs";

const people = [
  { id: "1", accountType: CLINICIAN },
  { id: "2", accountType: TRIAGE },
  { id: "3", accountType: CLINICIAN_WORDS[1] },
  { id: "4", accountType: TRIAGE },
  { id: "5", accountType: TRIAGE },
];

describe("account-type tabs on the admin user lists", () => {
  test("the phone's tabs, in its order", () => {
    expect(ACCOUNT_TABS.map(accountTabLabel)).toEqual(["All", "Clinicians", "Triage"]);
  });

  test("counts every tab; All is the whole list", () => {
    expect(countAccountTabs(people)).toEqual({ all: 5, clinicians: 2, triage: 3 });
    expect(countAccountTabs([])).toEqual({ all: 0, clinicians: 0, triage: 0 });
  });

  test("a tab shows only its people, under either clinician word", () => {
    expect(rowsOnAccountTab(people, "clinicians").map((p) => p.id)).toEqual(["1", "3"]);
    expect(rowsOnAccountTab(people, "triage").map((p) => p.id)).toEqual(["2", "4", "5"]);
    expect(rowsOnAccountTab(people, "all")).toEqual(people);
  });

  test("counts from a GROUP BY (Postgres counts may come back as text)", () => {
    expect(
      countFromGroups([
        { accountType: CLINICIAN, count: "4" },
        { accountType: TRIAGE, count: 2 },
      ]),
    ).toEqual({ all: 6, clinicians: 4, triage: 2 });
  });

  test("the route's kind parameter: anything unknown is All", () => {
    expect(parseAccountTab("clinicians")).toBe("clinicians");
    expect(parseAccountTab("triage")).toBe("triage");
    expect(parseAccountTab(null)).toBe("all");
    expect(parseAccountTab("x' or 1=1")).toBe("all");
  });

  test("SQL selects the stored word of the tab", () => {
    expect(storedWordFor("clinicians")).toBe(CLINICIAN);
    expect(storedWordFor("triage")).toBe(TRIAGE);
    expect(storedWordFor("all")).toBeNull();
  });

  test("an empty tab says which tab is empty", () => {
    expect(emptyAccountTabText("all", "No existing users found.")).toBe("No existing users found.");
    expect(emptyAccountTabText("clinicians", "x")).toBe("No clinicians in this list.");
    expect(emptyAccountTabText("triage", "x")).toBe("No triage accounts in this list.");
  });
});
