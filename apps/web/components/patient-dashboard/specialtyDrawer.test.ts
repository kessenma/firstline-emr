import { describe, expect, test } from "bun:test";
import { DRAWER_SPECIALTY_LIMIT, drawerDoneSave, drawerStartPicks } from "./specialtyDrawer";

describe("the narrow-screen specialty drawer: Done saves the ticked specialties", () => {
  test("opens with the patient's specialties ticked, at most two", () => {
    expect(drawerStartPicks(null)).toEqual([]);
    expect(drawerStartPicks(["Cardiology"])).toEqual(["Cardiology"]);
    expect(drawerStartPicks(["A", "B", "C"])).toHaveLength(DRAWER_SPECIALTY_LIMIT);
  });

  test("a new pick is saved", () => {
    expect(drawerDoneSave([], ["Cardiology"])).toEqual(["Cardiology"]);
    expect(drawerDoneSave(null, ["Cardiology", "Family medicine"])).toEqual(["Cardiology", "Family medicine"]);
    expect(drawerDoneSave(["Cardiology"], ["Family medicine"])).toEqual(["Family medicine"]);
    expect(drawerDoneSave(["Cardiology"], ["Cardiology", "Family medicine"])).toEqual(["Cardiology", "Family medicine"]);
  });

  test("nothing changed, or nothing ticked: nothing is saved", () => {
    expect(drawerDoneSave(["Cardiology"], ["Cardiology"])).toBeNull();
    expect(drawerDoneSave(["A", "B"], ["B", "A"])).toBeNull();
    expect(drawerDoneSave(["Cardiology"], [])).toBeNull();
    expect(drawerDoneSave(null, [])).toBeNull();
  });
});
