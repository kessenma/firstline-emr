// apps/web/lib/demo/portalEntry.test.ts
//
// The demo's "Open this patient's portal" (POST/GET /api/demo/portal-entry), without a database:
// it answers 404 unless the server is a demo (both keys, lib/demo/config.ts), needs a staff
// session and the chart rule, opens only patients on the portal, makes a "Demo" session for the
// patient's own chat, and hands due notices to the sender before it reports one. The database
// side (two visitors, a reset) runs in portalEntry.db.test.ts.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { UserSession } from "@/lib/dal";
import { setDemoMarkerLookupForTests } from "./config";
import {
  DEMO_DEVICE_LABEL,
  PORTAL_HOME,
  enterPatientPortal,
  noticeView,
  patientIdFromBody,
  patientNoticeOnDemo,
  type PortalEntryDeps,
} from "./portalEntry";
import {
  DEMO_PORTAL_BUTTON,
  demoNoticeLine,
  demoNoticeRecheckMs,
} from "@/components/patient-chart/telegram-messages/demoPortalNotice";

// Made-up ids, built from parts.
const uuid = (tail: string) => ["00000000", "0000", "4000", "8000", tail.padStart(12, "0")].join("-");
const PATIENT = uuid("1");
const OTHER = uuid("2");
const NOW = new Date("2026-12-23T10:00:00.000Z");

const visitor: UserSession = {
  isAuth: true,
  userId: uuid("99"),
  email: "admin-0123456789abcdef@visitor.demo.firstline.local",
  accountType: "triage",
  isAdmin: true,
  doctorSpecialty: [],
  demoSpace: uuid("77"),
} as UserSession;

let savedMode: string | undefined;

function server(mode: string | undefined, marker: boolean) {
  if (mode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = mode;
  setDemoMarkerLookupForTests(async () => marker, () => {});
}

beforeEach(() => {
  savedMode = process.env.DEMO_MODE;
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedMode;
  setDemoMarkerLookupForTests(null);
});

/** Every dependency but isDemo (the real one, through the marker lookup), each recording calls. */
function fakes(over: Partial<PortalEntryDeps> = {}) {
  const calls: string[] = [];
  const started: Array<{ patientId: string; chatId: string; deviceLabel: string }> = [];
  let ticks = 0;
  const notices: Array<Awaited<ReturnType<PortalEntryDeps["newestNotice"]>>> = [];
  const deps: Omit<PortalEntryDeps, "isDemo"> = {
    session: async () => {
      calls.push("session");
      return visitor;
    },
    mayOpenChart: async (_s, patientId) => {
      calls.push(`chart:${patientId}`);
      return patientId === PATIENT;
    },
    portalChatOf: async (patientId) => {
      calls.push(`chat:${patientId}`);
      return patientId === PATIENT ? "demo-0123456789abcdef" : null;
    },
    startSession: async (input) => {
      calls.push("start");
      started.push(input);
      return { token: "made-up-token", maxHours: 12 };
    },
    newestNotice: async () => {
      calls.push("notice");
      return notices.length > 1 ? notices.shift()! : (notices[0] ?? null);
    },
    sendDueNotices: async () => {
      calls.push("tick");
      ticks += 1;
    },
    now: () => NOW,
    ...over,
  };
  return { deps, calls, started, notices, ticks: () => ticks };
}

const body = (patientId: unknown = PATIENT) => JSON.stringify({ patientId });

describe("only on a demo", () => {
  test("DEMO_MODE unset: both answer 404 and nothing else is read", async () => {
    server(undefined, true);
    const f = fakes();
    expect(await enterPatientPortal(body(), f.deps)).toEqual({ status: 404 });
    expect(await patientNoticeOnDemo(PATIENT, f.deps)).toEqual({ status: 404 });
    expect(f.calls).toEqual([]);
  });

  test("DEMO_MODE=true without the demo marker: 404", async () => {
    server("true", false);
    const f = fakes();
    expect(await enterPatientPortal(body(), f.deps)).toEqual({ status: 404 });
    expect(await patientNoticeOnDemo(PATIENT, f.deps)).toEqual({ status: 404 });
    expect(f.calls).toEqual([]);
  });

  test("DEMO_MODE set to anything but true: 404", async () => {
    server("1", true);
    const f = fakes();
    expect(await enterPatientPortal(body(), f.deps)).toEqual({ status: 404 });
    expect(f.calls).toEqual([]);
  });

  test("the route answers notFound() first in both methods", () => {
    const route = readFileSync(join(import.meta.dir, "../../app/api/demo/portal-entry/route.ts"), "utf8");
    for (const method of ["POST", "GET"]) {
      const start = route.indexOf(`export async function ${method}(`);
      expect(start).toBeGreaterThan(-1);
      const first = route.slice(route.indexOf("{", start) + 1).trim().split("\n")[0].trim();
      expect(`${method}: ${first}`).toBe(`${method}: if (!(await isDemo())) notFound();`);
    }
  });
});

describe("POST: a portal session for the patient", () => {
  test("a visitor who may open the chart gets a Demo session for the patient's own chat", async () => {
    server("true", true);
    const f = fakes();
    const out = await enterPatientPortal(body(), f.deps);
    expect(out).toEqual({
      status: 200,
      body: { ok: true, url: PORTAL_HOME },
      cookie: { token: "made-up-token", maxAgeSeconds: 12 * 3600 },
    });
    expect(f.started).toEqual([{ patientId: PATIENT, chatId: "demo-0123456789abcdef", deviceLabel: DEMO_DEVICE_LABEL }]);
    expect(DEMO_DEVICE_LABEL).toBe("Demo");
  });

  test("signed out: 401, before the body is read", async () => {
    server("true", true);
    const f = fakes({ session: async () => null });
    expect(await enterPatientPortal(body(), f.deps)).toEqual({ status: 401, body: { error: "Unauthorized" } });
    expect(f.started).toEqual([]);
  });

  test("a body that isn't {patientId: <uuid>}: 400", async () => {
    server("true", true);
    const f = fakes();
    for (const bad of ["", "{", "[]", "null", body("x"), body(42), JSON.stringify({ patientId: PATIENT, chatId: "1" }), JSON.stringify({ id: PATIENT })]) {
      expect(await enterPatientPortal(bad, f.deps)).toEqual({ status: 400, body: { error: "Send the patient's id" } });
    }
    expect(f.started).toEqual([]);
  });

  test("a chart the caller can't open (another visitor's copy, a missing patient): 404, no session", async () => {
    server("true", true);
    const f = fakes();
    expect(await enterPatientPortal(body(OTHER), f.deps)).toEqual({ status: 404 });
    expect(f.calls).not.toContain(`chat:${OTHER}`);
    expect(f.started).toEqual([]);
  });

  test("a patient who doesn't use the portal: 404, no session", async () => {
    server("true", true);
    const f = fakes({ mayOpenChart: async () => true });
    expect(await enterPatientPortal(body(OTHER), f.deps)).toEqual({ status: 404 });
    expect(f.started).toEqual([]);
  });

  test("the id is read in lower case", () => {
    expect(patientIdFromBody(body(PATIENT.toUpperCase()))).toBe(PATIENT);
    expect(patientIdFromBody(body(` ${PATIENT}`))).toBeNull();
  });
});

describe("GET: the patient's newest notice", () => {
  const pending = (dueAt: Date) => ({
    kind: "doorbell" as const,
    status: "pending" as const,
    dueAt,
    sentAt: null,
    createdAt: new Date(NOW.getTime() - 60_000),
    errorCode: null,
  });

  test("no notice: null, no tick", async () => {
    server("true", true);
    const f = fakes();
    expect(await patientNoticeOnDemo(PATIENT, f.deps)).toEqual({ status: 200, body: { notice: null } });
    expect(f.ticks()).toBe(0);
  });

  test("a pending notice that is due goes to the sender first, then reads as simulated", async () => {
    server("true", true);
    const f = fakes();
    const sentAt = new Date(NOW.getTime() - 1000);
    f.notices.push(pending(new Date(NOW.getTime() - 5000)), {
      ...pending(new Date(NOW.getTime() - 5000)),
      status: "sent",
      sentAt,
    });
    const out = await patientNoticeOnDemo(PATIENT, f.deps);
    expect(f.ticks()).toBe(1);
    expect(out).toEqual({
      status: 200,
      body: { notice: { kind: "doorbell", status: "sent", at: sentAt.toISOString(), why: null } },
    });
  });

  test("a pending notice not yet due: no tick, answered with its due time", async () => {
    server("true", true);
    const f = fakes();
    const due = new Date(NOW.getTime() + 90_000);
    f.notices.push(pending(due));
    const out = await patientNoticeOnDemo(PATIENT, f.deps);
    expect(f.ticks()).toBe(0);
    expect(out).toEqual({ status: 200, body: { notice: { kind: "doorbell", status: "pending", at: due.toISOString(), why: null } } });
  });

  test("signed out, a bad id, a chart the caller can't open: 401, 400, 404; no notice read", async () => {
    server("true", true);
    const f = fakes({ session: async () => null });
    expect((await patientNoticeOnDemo(PATIENT, f.deps)).status).toBe(401);
    const g = fakes();
    expect((await patientNoticeOnDemo("nope", g.deps)).status).toBe(400);
    expect((await patientNoticeOnDemo(null, g.deps)).status).toBe(400);
    expect(await patientNoticeOnDemo(OTHER, g.deps)).toEqual({ status: 404 });
    expect(g.calls).not.toContain("notice");
  });

  test("a skipped notice carries its reason", () => {
    expect(
      noticeView({ ...pending(NOW), status: "skipped", errorCode: "read" }),
    ).toEqual({ kind: "doorbell", status: "skipped", at: pending(NOW).createdAt.toISOString(), why: "read" });
  });
});

describe("the chart's words", () => {
  const at = "2026-12-23T09:41:00.000Z";
  test("button", () => {
    expect(DEMO_PORTAL_BUTTON).toBe("Open this patient's portal");
  });
  test("one line per state, none without a notice", () => {
    expect(demoNoticeLine(null)).toBeNull();
    expect(demoNoticeLine({ kind: "doorbell", status: "sent", at, why: null }, "UTC")).toBe(
      "Telegram notice simulated at 09:41. A demo sends nothing to Telegram.",
    );
    expect(demoNoticeLine({ kind: "doorbell", status: "pending", at, why: null }, "UTC")).toBe(
      "Telegram notice waiting: it goes out at 09:41 unless the patient reads your message in the portal first.",
    );
    expect(demoNoticeLine({ kind: "doorbell", status: "skipped", at, why: "read" }, "UTC")).toBe(
      "No Telegram notice needed: the patient read your message in the portal.",
    );
  });
  test("asks again only while a notice waits", () => {
    expect(demoNoticeRecheckMs(null)).toBeNull();
    expect(demoNoticeRecheckMs({ kind: "doorbell", status: "pending", at, why: null })).toBe(20_000);
    expect(demoNoticeRecheckMs({ kind: "doorbell", status: "sent", at, why: null })).toBeNull();
  });
});
