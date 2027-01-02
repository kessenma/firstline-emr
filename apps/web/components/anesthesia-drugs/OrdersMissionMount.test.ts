// components/anesthesia-drugs/OrdersMissionMount.test.ts
// Where the admin's medication orders view mounts the mission filter and the line under a
// medicine (phase DR6), read from the view's code. What the parts draw is in OrdersMission.test.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("the orders view mounts the parts and nothing else of the feature", () => {
  const view = readFileSync(join(import.meta.dir, "../adminDashboard/sections/med-orders/MedOrdersView.tsx"), "utf8");
  const model = readFileSync(join(import.meta.dir, "../adminDashboard/sections/med-orders/MedOrderViewModel.ts"), "utf8");

  test("the line sits under the medicine's name, and is left out while the orders of an earlier filter are still on screen", () => {
    expect(view).toMatch(/<Clinical>\{med\.medication\}<\/Clinical>\s*\{!ordersOfEarlierFilter && <OrderSheetHint name=\{med\.medication\} rows=\{ofMission\.rows\} \/>\}/);
    expect(view.match(/<OrderSheetHint/g)).toHaveLength(1);
    expect(view.match(/<OrdersMissionBar/g)).toHaveLength(1);
  });

  test("the picked mission goes to the orders route as ?missionId=, and no mission leaves the address as it was", () => {
    expect(view).toContain("useMedOrdersViewModel(ofMission.missionId)");
    expect(model).toContain('`/api/admin/GET/med-orders?page=${pageParam}&limit=20${missionId ? `&missionId=${encodeURIComponent(missionId)}` : ""}`');
    expect(model).toContain('queryKey: missionId ? ["medOrders", missionId] : ["medOrders"]');
  });
});
