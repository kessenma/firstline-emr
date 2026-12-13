// The patient-names read for a reopened send (names.ts): admin guard, response shape, report ids,
// no names in logs. The database part is in names.db.test.ts.
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { JobApiError } from "../jobs/confirm";
import type { JobReport } from "../jobs/types";
import { displayName, patientIdsInReport, patientNamesRoute, type PatientNamesRouteDeps } from "./names";

const JOB = "00000000-0000-4000-8000-0000000000aa";
const P1 = "00000000-0000-4000-8000-000000000001";
const P2 = "00000000-0000-4000-8000-000000000002";
const req = () => new Request(`http://localhost/api/admin/data-exchange/jobs/${JOB}/patient-names`);

function deps(over: Partial<PatientNamesRouteDeps> & { session?: { userId: string; isAdmin: boolean } | null } = {}) {
  const calls: string[] = [];
  const session = over.session === undefined ? { userId: "admin-1", isAdmin: true } : over.session;
  const d: Partial<PatientNamesRouteDeps> = {
    verify: async () => session,
    actor: async (userId) => ({ userId, name: "Made-up Admin" }),
    names:
      over.names ??
      (async (id) => {
        calls.push(id);
        return { names: { [P1]: "Made-up Layla Testperson" } };
      }),
  };
  return { d, calls };
}

describe("GET /jobs/{id}/patient-names", () => {
  let spies: Array<{ mockRestore(): void }> = [];
  afterEach(() => {
    for (const s of spies) s.mockRestore();
    spies = [];
  });

  test("401 signed out; the names are never read", async () => {
    const { d, calls } = deps({ session: null });
    const res = await patientNamesRoute(req(), JOB, d);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in first" });
    expect(calls).toEqual([]);
  });

  test("403 for a non-admin; the names are never read", async () => {
    const { d, calls } = deps({ session: { userId: "u", isAdmin: false } });
    const res = await patientNamesRoute(req(), JOB, d);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Admins only" });
    expect(calls).toEqual([]);
  });

  test("an admin gets { names: { patientId: name } } for that job, not cached", async () => {
    const { d, calls } = deps();
    const res = await patientNamesRoute(req(), JOB, d);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ names: { [P1]: "Made-up Layla Testperson" } });
    expect(calls).toEqual([JOB]);
  });

  test("errors keep the jobs API's shape: unknown job 404, not a send 400", async () => {
    const notFound = deps({ names: async () => Promise.reject(new JobApiError(404, "No such job")) });
    const res = await patientNamesRoute(req(), JOB, notFound.d);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No such job" });
    const notSend = deps({ names: async () => Promise.reject(new JobApiError(400, "Only a send has patient names")) });
    expect((await patientNamesRoute(req(), JOB, notSend.d)).status).toBe(400);
  });

  test("an unexpected failure answers 500 and logs no name", async () => {
    const lines: string[] = [];
    for (const k of ["error", "log", "warn", "info"] as const) {
      spies.push(spyOn(console, k).mockImplementation((...a: unknown[]) => void lines.push(a.map(String).join(" "))));
    }
    const boom = deps({
      names: async () => {
        throw new Error("lookup failed for Made-up Layla Testperson");
      },
    });
    const res = await patientNamesRoute(req(), JOB, boom.d);
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("Layla");
    expect(lines.join("\n")).not.toContain("Layla");
    // A good call logs nothing at all.
    lines.length = 0;
    await patientNamesRoute(req(), JOB, deps().d);
    expect(lines).toEqual([]);
  });
});

describe("helpers", () => {
  test("patient ids from the report only: deduped, lower-cased, ids only", () => {
    const report = {
      byType: {},
      send: [
        { patientId: P1, ready: true, reasons: [], externalId: "1", items: [] },
        { patientId: P2.toUpperCase(), ready: false, reasons: ["No gender"], externalId: null, items: [] },
        { patientId: P1, ready: true, reasons: [], externalId: "1", items: [] },
        { patientId: "not-an-id", ready: true, reasons: [], externalId: null, items: [] },
      ],
    } as unknown as JobReport;
    expect(patientIdsInReport(report)).toEqual([P1, P2]);
    expect(patientIdsInReport(null)).toEqual([]);
    expect(patientIdsInReport({ byType: {} } as JobReport)).toEqual([]);
  });

  test("display names as the readiness list writes them", () => {
    expect(displayName("Layla", "Testperson")).toBe("Layla Testperson");
    expect(displayName(" Layla ", null)).toBe("Layla");
    expect(displayName("", "  ")).toBeNull();
  });
});
