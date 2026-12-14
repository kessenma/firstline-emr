// The admin routes for automatic sending (_lib/handlers.ts): every route answers 401 signed out
// and 403 for a non-admin without doing any work, 400 for a bad body or query, and 200 with the
// work's answer (not cached). The work itself is lib/fhir/autosend/admin.ts (admin.db.test.ts).
import { describe, expect, test } from "bun:test";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import type { AutoSendStatus, TickAnswer } from "@/lib/fhir/autosend/api";
import { encodeCursor } from "@/lib/fhir/autosend/admin";
import { autoSendHandlers, type AutoSendWork } from "./handlers";

const BASE = "http://localhost/api/admin/data-exchange/auto-send";
const P1 = "00000000-0000-4000-8000-000000000001";
const M1 = "00000000-0000-4000-8000-0000000000a1";

const STATUS = { mode: "off", state: "off" } as unknown as AutoSendStatus;
const TICK: TickAnswer = { state: "off", waiting: 0, sentThisTick: 0, nextInMs: 15000 };

type Session = { userId: string; isAdmin: boolean } | null;

function setup(session: Session = { userId: "admin-1", isAdmin: true }, override: Partial<AutoSendWork> = {}) {
  const calls: Array<[string, unknown?]> = [];
  const work: AutoSendWork = {
    status: async () => (calls.push(["status"]), STATUS),
    update: async (_a, body) => (calls.push(["update", body]), STATUS),
    start: async (_a, body) => (calls.push(["start", body]), { status: STATUS, jobId: null }),
    pause: async () => (calls.push(["pause"]), STATUS),
    resume: async () => (calls.push(["resume"]), STATUS),
    retry: async (_a, body) => (calls.push(["retry", body]), STATUS),
    tick: async () => (calls.push(["tick"]), TICK),
    list: async (q) => (calls.push(["list", q]), { rows: [], nextCursor: null }),
    ...override,
  };
  const h = autoSendHandlers({
    verify: async () => session,
    actor: async (userId) => ({ userId, name: "Made-up Admin" }),
    work,
  });
  return { h, calls };
}

const json = (method: string, path: string, body?: unknown) =>
  new Request(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

type Route = {
  name: keyof ReturnType<typeof autoSendHandlers>;
  req: () => Request;
  /** A request the route must refuse with 400, when it reads a body or query. */
  bad?: () => Request;
  /** The work call a good request makes. */
  expectCall: [string, unknown?];
};

const ROUTES: Route[] = [
  { name: "status", req: () => json("GET", ""), expectCall: ["status"] },
  {
    name: "update",
    req: () => json("PUT", "", { mode: "missions", missionIds: [M1], confirmServer: "https://emr.example.test" }),
    bad: () => json("PUT", "", { mode: "sometimes" }),
    expectCall: ["update", { mode: "missions", missionIds: [M1], confirmServer: "https://emr.example.test" }],
  },
  {
    name: "start",
    req: () => json("POST", "/start", { choice: "send_existing" }),
    bad: () => json("POST", "/start", { choice: "everything" }),
    expectCall: ["start", { choice: "send_existing" }],
  },
  { name: "pause", req: () => json("POST", "/pause"), expectCall: ["pause"] },
  { name: "resume", req: () => json("POST", "/resume"), expectCall: ["resume"] },
  {
    name: "retry",
    req: () => json("POST", "/retry", { patientId: P1 }),
    bad: () => json("POST", "/retry", { patientId: "not-an-id" }),
    expectCall: ["retry", { patientId: P1 }],
  },
  { name: "tick", req: () => json("POST", "/tick"), expectCall: ["tick"] },
  {
    name: "list",
    req: () => json("GET", `/patients?state=needs_attention&cursor=${encodeCursor(50)}`),
    bad: () => json("GET", "/patients?state=everyone"),
    expectCall: ["list", { state: "needs_attention", offset: 50 }],
  },
];

describe("auto-send admin routes", () => {
  for (const r of ROUTES) {
    describe(r.name, () => {
      test("401 signed out; no work", async () => {
        const { h, calls } = setup(null);
        const res = await h[r.name](r.req());
        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({ error: "Sign in first" });
        expect(calls).toEqual([]);
      });

      test("403 for a non-admin; no work", async () => {
        const { h, calls } = setup({ userId: "doctor-1", isAdmin: false });
        const res = await h[r.name](r.req());
        expect(res.status).toBe(403);
        expect(await res.json()).toEqual({ error: "Admins only" });
        expect(calls).toEqual([]);
      });

      if (r.bad) {
        test("400 for a bad body or query; no work", async () => {
          const { h, calls } = setup();
          const res = await h[r.name](r.bad!());
          expect(res.status).toBe(400);
          expect(typeof (await res.json()).error).toBe("string");
          expect(calls).toEqual([]);
        });
      }

      test("200 with the work's answer, not cached", async () => {
        const { h, calls } = setup();
        const res = await h[r.name](r.req());
        expect(res.status).toBe(200);
        expect(res.headers.get("cache-control")).toBe("no-store");
        expect(calls).toEqual([r.expectCall]);
      });
    });
  }

  test("PUT and start refuse a missing or broken JSON body with 400", async () => {
    const { h, calls } = setup();
    expect((await h.update(json("PUT", ""))).status).toBe(400);
    expect((await h.update(json("PUT", "", "{not json"))).status).toBe(400);
    expect((await h.start(json("POST", "/start"))).status).toBe(400);
    expect(calls).toEqual([]);
  });

  test("retry without a body means every failed and needs-attention row", async () => {
    const { h, calls } = setup();
    expect((await h.retry(json("POST", "/retry"))).status).toBe(200);
    expect(calls).toEqual([["retry", {}]]);
  });

  test("GET carries how long sending has been stuck (stuckSince) for the card", async () => {
    const stuck = { ...STATUS, state: "backing_off", stuckSince: "2026-12-14T10:00:00.000Z" } as AutoSendStatus;
    const { h } = setup(undefined, { status: async () => stuck });
    const res = await h.status(json("GET", ""));
    expect(res.status).toBe(200);
    const body = (await res.json()) as AutoSendStatus;
    expect(body.state).toBe("backing_off");
    expect(body.stuckSince).toBe("2026-12-14T10:00:00.000Z");
  });

  test("the work's own refusals keep their status and words (409, 404)", async () => {
    const { h } = setup(undefined, {
      update: async () => {
        throw new JobApiError(409, "Sign in to OpenEMR first");
      },
      retry: async () => {
        throw new JobApiError(404, "That patient isn't in the list");
      },
    });
    const a = await h.update(json("PUT", "", { mode: "all", confirmServer: "x" }));
    expect(a.status).toBe(409);
    expect(await a.json()).toEqual({ error: "Sign in to OpenEMR first" });
    const b = await h.retry(json("POST", "/retry", { patientId: P1 }));
    expect(b.status).toBe(404);
  });

  test("an unexpected failure answers 500 without its message", async () => {
    const orig = console.error;
    console.error = () => {};
    try {
      const { h } = setup(undefined, {
        status: async () => {
          throw new Error("made-up failure naming Made-up Patient");
        },
      });
      const res = await h.status(json("GET", ""));
      expect(res.status).toBe(500);
      expect(JSON.stringify(await res.json())).not.toContain("Made-up Patient");
    } finally {
      console.error = orig;
    }
  });
});
