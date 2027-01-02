// apps/web/lib/demo/ownSetup.test.ts
//
// A visitor switches their own demo between surgical missions and telehealth (POST
// /api/demo/setup, org-modules D14), without a database: whose demo, what is refused, and that
// nothing answers off a demo. The entry's `setup` field is read by entryChoice.ts.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDemoBlocked, type DemoSetup } from "@firstline/shared/demo";
import { setDemoMarkerLookupForTests } from "./config";
import { readDemoChoice } from "./entryChoice";
import { setOwnSetup } from "./ownSetup";
import { SETUP_NOT_A_VISITOR, type SetupWrite } from "./visitorSetup";

const VISITOR = "c0ffee00-0000-4000-8000-000000000001";
const SEEDED = "c0ffee00-0000-4000-8000-000000000002";

let savedMode: string | undefined;
function server(mode: string | undefined, marker: boolean) {
  if (mode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = mode;
  setDemoMarkerLookupForTests(async () => marker, () => {});
}

function writer() {
  const calls: Array<[string, DemoSetup]> = [];
  const write = async (userId: string, setup: DemoSetup): Promise<SetupWrite> => {
    calls.push([userId, setup]);
    return userId === VISITOR ? { ok: true, setup, moved: 0 } : { ok: false, status: 403, error: SETUP_NOT_A_VISITOR };
  };
  return { calls, write };
}

beforeEach(() => {
  savedMode = process.env.DEMO_MODE;
  server("true", true);
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedMode;
  setDemoMarkerLookupForTests(null);
});

describe("a visitor switches their own demo", () => {
  test("either answer, for the session's own account", async () => {
    for (const setup of ["telehealth", "surgical"] as const) {
      const w = writer();
      const out = await setOwnSetup({ bodyText: JSON.stringify({ setup }), userId: VISITOR, write: w.write });
      expect(out).toEqual({ status: 200, body: { ok: true, setup } });
      expect(w.calls).toEqual([[VISITOR, setup]]);
    }
  });

  test("a seeded account gets the demo's refusal", async () => {
    const out = await setOwnSetup({ bodyText: '{"setup":"telehealth"}', userId: SEEDED, write: writer().write });
    expect(out.status).toBe(403);
    expect(isDemoBlocked(403, out.body)).toBe(true);
  });

  test("nobody signed in, another word, another field, or no body: refused before any write", async () => {
    const cases: Array<[string, string | null, number]> = [
      ['{"setup":"telehealth"}', null, 401],
      ['{"setup":"both"}', VISITOR, 400],
      ['{"setup":"Telehealth"}', VISITOR, 400],
      ['{"setup":"telehealth","userId":"x"}', VISITOR, 400],
      ["", VISITOR, 400],
      ["not json", VISITOR, 400],
    ];
    for (const [bodyText, userId, status] of cases) {
      const w = writer();
      expect((await setOwnSetup({ bodyText, userId, write: w.write })).status).toBe(status);
      expect(w.calls).toEqual([]);
    }
  });

  test("off a demo: not found, nothing read", async () => {
    server(undefined, false);
    const w = writer();
    expect((await setOwnSetup({ bodyText: '{"setup":"telehealth"}', userId: VISITOR, write: w.write })).status).toBe(404);
    expect(w.calls).toEqual([]);
  });

  test("the route takes the account from the session and names no space", () => {
    const route = readFileSync(join(import.meta.dir, "../../app/api/demo/setup/route.ts"), "utf8");
    expect(route).toContain("session?.userId");
    expect(route).not.toMatch(/body\.(userId|demoSpace|space)/);
  });
});

describe("the entry's setup field", () => {
  test("taken with any choice, and absent changes nothing", () => {
    expect(readDemoChoice({ role: "triage", adminRights: false, setup: "telehealth" })).toEqual({
      ok: true,
      choice: expect.objectContaining({ resume: false, setup: "telehealth" }),
    });
    expect(readDemoChoice({ resume: true, setup: "surgical" })).toEqual({ ok: true, choice: { resume: true, setup: "surgical" } });
    const without = readDemoChoice({ role: "triage", adminRights: false });
    expect(without.ok && "setup" in without.choice).toBe(false);
  });
  test("another word is refused", () => {
    for (const setup of ["both", "", "Telehealth", 1]) {
      expect(readDemoChoice({ role: "triage", adminRights: false, setup }).ok).toBe(false);
    }
  });
});
