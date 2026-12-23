// apps/web/lib/portal/me.test.ts
import { expect, test } from "bun:test";
import { orderDevices } from "./me";

test("this device first, then the most recently used", () => {
  const devices = [
    { id: "a", current: false, lastSeenAt: "2026-12-20T08:00:00.000Z" },
    { id: "b", current: false, lastSeenAt: "2026-12-20T09:00:00.000Z" },
    { id: "c", current: true, lastSeenAt: "2026-12-20T07:00:00.000Z" },
  ];
  expect(orderDevices(devices).map((d) => d.id)).toEqual(["c", "b", "a"]);
  expect(devices.map((d) => d.id)).toEqual(["a", "b", "c"]);
});
