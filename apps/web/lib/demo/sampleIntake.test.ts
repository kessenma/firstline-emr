// apps/web/lib/demo/sampleIntake.test.ts
//
// "Send sample Arabic intake" (POST /api/demo/sample-intake), without a database: who may, the
// limit, what is created and that MedGemma is asked for exactly those patients. The patients
// themselves are checked for what the demo needs to show.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isDemoBlocked, SAMPLE_INTAKE_MAX_SENDS } from "@firstline/shared/demo";
import { setDemoMarkerLookupForTests } from "./config";
import { dobForAge, sendSampleIntake, type SampleIntakeDeps } from "./sampleIntake";
import { SAMPLE_INTAKE_CASES } from "./sampleIntakeCases";

const VISITOR = "c0ffee00-0000-4000-8000-000000000001";
const SEEDED = "c0ffee00-0000-4000-8000-000000000002";
const SPACE = "5bace000-0000-4000-8000-000000000001";

let savedMode: string | undefined;
function server(mode: string | undefined, marker: boolean) {
  if (mode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = mode;
  setDemoMarkerLookupForTests(async () => marker, () => {});
}

function fakes(held = 0, runNowOk = true) {
  const created: Array<{ spike: string; userId: string; space: string }> = [];
  const asked: string[][] = [];
  const deps: SampleIntakeDeps = {
    account: async (id) =>
      id === VISITOR ? { demoSpace: SPACE, visitorId: "v1" } : id === SEEDED ? { demoSpace: null, visitorId: null } : null,
    countInSpace: async () => held,
    create: async (c, creator) => {
      created.push({ spike: c.spikeId, userId: creator.userId, space: creator.demoSpace });
      return `p-${created.length}`;
    },
    runNow: async (ids) => {
      asked.push([...ids]);
      return { ok: runNowOk };
    },
  };
  return { deps, created, asked };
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

describe("who may send it", () => {
  test("a visitor: five patients in their own space, then MedGemma for exactly those", async () => {
    const f = fakes();
    const out = await sendSampleIntake({ userId: VISITOR, deps: f.deps });
    expect(out.status).toBe(200);
    expect(f.created.map((c) => c.spike)).toEqual(SAMPLE_INTAKE_CASES.map((c) => c.spikeId));
    for (const c of f.created) expect(c).toMatchObject({ userId: VISITOR, space: SPACE });
    expect(f.asked).toEqual([["p-1", "p-2", "p-3", "p-4", "p-5"]]);
    expect(out.body).toMatchObject({ ok: true, patientIds: ["p-1", "p-2", "p-3", "p-4", "p-5"], medgemmaAsked: true });
  });

  test("MedGemma not connected: the patients still arrive, and the answer says it was not asked", async () => {
    const out = await sendSampleIntake({ userId: VISITOR, deps: fakes(0, false).deps });
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ medgemmaAsked: false });
  });

  test("the visitor's telehealth clinicians are made sure of first, and a failure there stops nothing", async () => {
    const order: string[] = [];
    const f = fakes();
    const create = f.deps.create;
    f.deps.create = async (...args) => {
      order.push("create");
      return create(...args);
    };
    f.deps.clinicians = async (space) => {
      order.push(`clinicians ${space}`);
    };
    expect((await sendSampleIntake({ userId: VISITOR, deps: f.deps })).status).toBe(200);
    expect(order[0]).toBe(`clinicians ${SPACE}`);
    expect(order.filter((o) => o === "create")).toHaveLength(SAMPLE_INTAKE_CASES.length);

    const g = fakes();
    g.deps.clinicians = async () => {
      throw new Error("no database");
    };
    const out = await sendSampleIntake({ userId: VISITOR, deps: g.deps });
    expect(out.status).toBe(200);
    expect(g.created).toHaveLength(SAMPLE_INTAKE_CASES.length);
  });

  test("the reviewer or seeded staff: the demo's refusal, nothing created", async () => {
    const f = fakes();
    const out = await sendSampleIntake({ userId: SEEDED, deps: f.deps });
    expect(out.status).toBe(403);
    expect(isDemoBlocked(403, out.body)).toBe(true);
    expect(f.created).toEqual([]);
  });

  test("nobody signed in: 401; off a demo: 404; nothing created", async () => {
    const f = fakes();
    expect((await sendSampleIntake({ userId: null, deps: f.deps })).status).toBe(401);
    server(undefined, false);
    expect((await sendSampleIntake({ userId: VISITOR, deps: f.deps })).status).toBe(404);
    expect(f.created).toEqual([]);
  });

  test(`at most ${SAMPLE_INTAKE_MAX_SENDS} sends per space`, async () => {
    const f = fakes(SAMPLE_INTAKE_MAX_SENDS * SAMPLE_INTAKE_CASES.length);
    expect((await sendSampleIntake({ userId: VISITOR, deps: f.deps })).status).toBe(409);
    expect(f.created).toEqual([]);
  });

  test("the route takes the account from the session and names no space", () => {
    const route = readFileSync(join(import.meta.dir, "../../app/api/demo/sample-intake/route.ts"), "utf8");
    expect(route).toContain("session?.userId");
    expect(route).not.toMatch(/request\.json|body\.(userId|demoSpace|space)/);
  });
});

describe("the made-up patients", () => {
  test("five, in Arabic, from the spike's invented cases", () => {
    expect(SAMPLE_INTAKE_CASES).toHaveLength(5);
    for (const c of SAMPLE_INTAKE_CASES) {
      expect(c.chiefComplaint).toMatch(/[\u0600-\u06FF]/);
      expect(c.firstName).toMatch(/[\u0600-\u06FF]/);
      expect(c.age).toBeGreaterThan(17);
    }
    expect(new Set(SAMPLE_INTAKE_CASES.map((c) => c.spikeId)).size).toBe(5);
  });
  test("a red-flag form, a mental-health form and a thin form are among them", () => {
    const ids = SAMPLE_INTAKE_CASES.map((c) => c.spikeId);
    expect(ids).toContain("r1"); // chest pain to the left arm with sweating
    expect(ids).toContain("h10"); // caregiver exhaustion, crying every day
    const thin = SAMPLE_INTAKE_CASES.find((c) => c.spikeId === "v1")!;
    expect(thin.chiefComplaint.split(/\s+/).length).toBeLessThanOrEqual(3);
    expect(thin.medicationItems).toEqual([]);
  });
  test("an age gives a date of birth that reads as that age all year", () => {
    for (const day of ["2026-01-01T12:00:00Z", "2026-06-30T12:00:00Z", "2026-12-31T12:00:00Z"]) {
      const now = new Date(day);
      const dob = dobForAge(55, now);
      expect(now.getUTCFullYear() - dob.getUTCFullYear()).toBe(55);
      expect(dob.getUTCMonth()).toBe(0);
    }
  });
});
