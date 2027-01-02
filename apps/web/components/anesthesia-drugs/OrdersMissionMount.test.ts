// components/anesthesia-drugs/OrdersMissionMount.test.ts
// Where the admin's medication orders view mounts the mission filter and the column beside its
// medicines (phase DR6), read from the view's code. What the parts draw is in OrdersMission.test.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("the orders view mounts the parts and nothing else of the feature", () => {
  const view = readFileSync(join(import.meta.dir, "../adminDashboard/sections/med-orders/MedOrdersView.tsx"), "utf8");
  const model = readFileSync(join(import.meta.dir, "../adminDashboard/sections/med-orders/MedOrderViewModel.ts"), "utf8");

  test("the column sits after the medicine's name, only with a mission picked, and is empty while the orders of an earlier filter are still on screen", () => {
    const column = view.slice(view.indexOf('key: "medications-sheet"'), view.indexOf('key: "medications-dosage"'));
    expect(view.indexOf('key: "medications-name"')).toBeLessThan(view.indexOf('key: "medications-sheet"'));
    expect(column).toContain(`header: "On this mission's sheet",`);
    expect(column).toContain("hidden: !visibleGroups.medications || ofMission.missionId === null,");
    expect(column).toContain("<OrderSheetCells medications={item.medications} rows={ordersOfEarlierFilter ? [] : ofMission.rows} />");
    expect(view.match(/<OrderSheetCells/g)).toHaveLength(1);
    expect(view.match(/<OrdersMissionBar/g)).toHaveLength(1);
    // Nothing is drawn under a medicine's name: the names stay in step with their dosages.
    expect(view).toMatch(/<Clinical>\{med\.medication\}<\/Clinical>\s*\{index < item\.medications\.length - 1 && \(/);
  });

  test("the column's header is marked for translation with the table's other headers", () => {
    const headers = readFileSync(join(import.meta.dir, "../../lib/i18n/tableHeaders.ts"), "utf8");
    expect(headers).toContain(`msg("On this mission's sheet"),`);
  });

  test("the picked mission goes to the orders route as ?missionId=, and no mission leaves the address as it was", () => {
    expect(view).toContain("useMedOrdersViewModel(ofMission.missionId)");
    expect(model).toContain('`/api/admin/GET/med-orders?page=${pageParam}&limit=20${missionId ? `&missionId=${encodeURIComponent(missionId)}` : ""}`');
    expect(model).toContain('queryKey: missionId ? ["medOrders", missionId] : ["medOrders"]');
  });
});
