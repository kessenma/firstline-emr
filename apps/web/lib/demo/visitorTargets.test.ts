// apps/web/lib/demo/visitorTargets.test.ts
//
// Off a demo the by-id checks never read the database and never refuse anything
// (docs/features/demo-per-visitor.md). On a demo they run against Postgres in
// visitors.db.test.ts. The marker lookup is replaced, so a database read would show as a call.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chartAccessGrants, chartAccessLog } from "@/db/schema";
import { setDemoMarkerLookupForTests } from "./config";
import {
  demoVisitorFilter,
  demoVisitorRowFilter,
  isAnotherVisitorsAccount,
  isAnotherVisitorsRow,
  namesAnotherVisitor,
} from "./visitorTargets";

const SOME_ID = "11111111-2222-4333-8444-555555555555";
const VIEWER = "99999999-2222-4333-8444-555555555555";

describe("by-id checks off a demo", () => {
  const before = process.env.DEMO_MODE;
  let markerReads = 0;

  beforeAll(() => {
    delete process.env.DEMO_MODE;
    setDemoMarkerLookupForTests(async () => {
      markerReads += 1;
      return true;
    });
  });

  afterAll(() => {
    if (before === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = before;
    setDemoMarkerLookupForTests(null);
  });

  test("nothing is another visitor's and no list is narrowed", async () => {
    expect(await namesAnotherVisitor(VIEWER, [SOME_ID])).toBe(false);
    expect(await isAnotherVisitorsAccount(VIEWER, SOME_ID)).toBe(false);
    expect(
      await isAnotherVisitorsRow(VIEWER, chartAccessGrants, chartAccessGrants.id, chartAccessGrants.userId, SOME_ID),
    ).toBe(false);
    expect(await demoVisitorRowFilter(chartAccessLog.userId, VIEWER)).toBeUndefined();
    expect(await demoVisitorFilter(VIEWER)).toBeUndefined();
    // Without the switch the demo marker is never even looked up.
    expect(markerReads).toBe(0);
  });

  test("ids that can't be accounts answer false before anything else", async () => {
    process.env.DEMO_MODE = "true";
    try {
      expect(await namesAnotherVisitor(VIEWER, [])).toBe(false);
      expect(await namesAnotherVisitor(VIEWER, [null, 7, "not-an-id", { id: SOME_ID }])).toBe(false);
      expect(await isAnotherVisitorsAccount(VIEWER, undefined)).toBe(false);
      expect(markerReads).toBe(0);
    } finally {
      delete process.env.DEMO_MODE;
    }
  });
});
