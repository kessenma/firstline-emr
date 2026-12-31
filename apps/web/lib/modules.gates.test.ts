// apps/web/lib/modules.gates.test.ts
// The server entry points of the surgery and anesthesia modules answer through the seam
// (org-modules plan, D10, D12): the My cases gate, the anesthesia gate and the notice sender.
// With today's data (no stored switch) nothing changes; with surgery switched off (a stand-in
// for the Phase 1 table) writes are refused with `feature_off` and case-list notices stop.
//
// No database: the seam's readers are swapped in place, and "@/lib/dal" is the shared stand-in
// that hands over to the real module when this file ends.
import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import { ANESTHESIA_RECORD_FEATURE, featureOffMessage } from "@firstline/shared/beta-features";
import { moduleOffMessage } from "@firstline/shared/modules";
import { NOTICE_KIND_IDS, noticeKind, noticeModuleOf, type NoticeKindId } from "@firstline/shared/notifications";
import { CLINICIAN } from "@firstline/shared/user";
import { dalStandIn } from "@/lib/testing/dalStandIn";

const DOCTOR = {
  isAuth: true,
  userId: "aaaaaaaa-0000-4000-8000-0000000000d1",
  email: "doctor@example.test",
  accountType: CLINICIAN,
  isAdmin: false,
  doctorSpecialty: [],
};
const dal = dalStandIn(() => DOCTOR);
mock.module("@/lib/dal", () => dal.module);
afterAll(() => dal.handOver());

const { moduleReaders } = await import("./modules");
const { gate, READ_ONLY_BODY_ROUTES, surgeryOffResponse } = await import("./my-cases/http");
const importRoute = await import("@/app/api/my-cases/import/route");
const { runMyCasesSweep } = await import("./my-cases/sweep");
const { featureGate } = await import("./anesthesia/http");
const { notificationService } = await import("./NotificationService");

const real = { ...moduleReaders };
afterEach(() => Object.assign(moduleReaders, real));

function given(opts: { surgery: boolean; beta: boolean }) {
  moduleReaders.switchRows = async () => (opts.surgery ? [] : [{ key: "surgery", enabled: false }]);
  moduleReaders.betaFeature = async () => opts.beta;
  moduleReaders.betaFeatures = async () => (opts.beta ? [ANESTHESIA_RECORD_FEATURE] : []);
}

const req = (method: string) => new Request("http://localhost/api/my-cases/cases", { method });

describe("the My cases gate", () => {
  test("today (no stored switch): reads and writes pass as before", async () => {
    given({ surgery: true, beta: false });
    expect((await gate(req("GET"))).ok).toBe(true);
    expect((await gate(req("POST"))).ok).toBe(true);
    expect((await gate(req("PATCH"))).ok).toBe(true);
  });

  test("surgery off: a write is refused with feature_off and the module's sentence", async () => {
    given({ surgery: false, beta: false });
    const g = await gate(req("POST"));
    expect(g.ok).toBe(false);
    if (g.ok) return;
    expect(g.response.status).toBe(403);
    expect(await g.response.json()).toEqual({ error: moduleOffMessage("surgery"), code: "feature_off" });
  });

  test("surgery off: a read still answers (D10)", async () => {
    given({ surgery: false, beta: false });
    expect((await gate(req("GET"))).ok).toBe(true);
  });
});

describe("the anesthesia gate", () => {
  test("Beta on: passes", async () => {
    given({ surgery: true, beta: true });
    expect((await featureGate(req("POST"))).ok).toBe(true);
  });

  test("Beta off: the same 403 body as before the seam", async () => {
    given({ surgery: true, beta: false });
    const g = await featureGate(req("POST"));
    expect(g.ok).toBe(false);
    if (g.ok) return;
    expect(g.response.status).toBe(403);
    expect(await g.response.json()).toEqual({ error: featureOffMessage(ANESTHESIA_RECORD_FEATURE), code: "feature_off" });
  });

  test("surgery off: refused whatever the Beta switch, naming surgery", async () => {
    given({ surgery: false, beta: true });
    const g = await featureGate(req("POST"));
    expect(g.ok).toBe(false);
    if (g.ok) return;
    expect(await g.response.json()).toEqual({ error: moduleOffMessage("surgery"), code: "feature_off" });
  });
});

describe("the notice sender (D12)", () => {
  test("surgery off: a case-list notice is dropped before anything is written", async () => {
    given({ surgery: false, beta: false });
    const result = await notificationService.send({
      type: "patient_update",
      category: "case_list",
      message: "A made-up notice.",
      recipientIds: [DOCTOR.userId],
    });
    expect(result.totalCount).toBe(0);
    expect(result.pushSentCount).toBe(0);
  });
});

/**
 * Sends one notice of a catalog kind the way its real sender does (kind and category), to nobody:
 * a notice that passes the module check reaches the recipient step and logs "No recipients"; a
 * dropped one returns before it. No database either way.
 */
async function passesModuleCheck(id: NoticeKindId): Promise<boolean> {
  const k = noticeKind(id);
  const logs: string[] = [];
  const log = console.log;
  console.log = (...args: unknown[]) => void logs.push(args.map(String).join(" "));
  try {
    const result = await notificationService.send({
      type: k.rowType ?? "system_notification",
      notice: id,
      ...(k.category ? { category: k.category } : {}),
      message: k.sample.message,
      recipientIds: [],
    });
    expect(result.totalCount).toBe(0);
  } finally {
    console.log = log;
  }
  return logs.some((l) => l.includes("No recipients"));
}

describe("the notice sender, kind by kind (D12)", () => {
  for (const id of NOTICE_KIND_IDS) {
    const module = noticeModuleOf(id);
    if (module === "surgery") {
      test(`${id}: sent with surgery on, dropped with surgery off`, async () => {
        given({ surgery: true, beta: false });
        expect(await passesModuleCheck(id)).toBe(true);
        given({ surgery: false, beta: true });
        expect(await passesModuleCheck(id)).toBe(false);
      });
    } else if (module === "anesthesia_record") {
      test(`${id}: sent with the anesthesia record on, dropped with its Beta switch off or surgery off`, async () => {
        given({ surgery: true, beta: true });
        expect(await passesModuleCheck(id)).toBe(true);
        given({ surgery: true, beta: false });
        expect(await passesModuleCheck(id)).toBe(false);
        given({ surgery: false, beta: true });
        expect(await passesModuleCheck(id)).toBe(false);
      });
    } else {
      test(`${id}: core, sent whatever is switched off`, async () => {
        given({ surgery: false, beta: false });
        expect(await passesModuleCheck(id)).toBe(true);
      });
    }
  }

  test("a case-list notice that names no kind still counts as surgery", async () => {
    given({ surgery: true, beta: false });
    const logs: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => void logs.push(args.map(String).join(" "));
    try {
      await notificationService.send({ type: "patient_update", category: "case_list", message: "A made-up notice.", recipientIds: [] });
    } finally {
      console.log = log;
    }
    expect(logs.some((l) => l.includes("No recipients"))).toBe(true);
  });
});

describe("the reminder sweep (D12)", () => {
  test("surgery off: every step is skipped before it touches the database", async () => {
    given({ surgery: false, beta: true });
    const asked: string[] = [];
    const rows = moduleReaders.switchRows;
    moduleReaders.switchRows = async () => {
      asked.push("switches");
      return rows();
    };
    const errors: string[] = [];
    const error = console.error;
    console.error = (...args: unknown[]) => void errors.push(args.map(String).join(" "));
    try {
      // Steps that ran would reach the database, which this file has none of, and log a failure.
      expect(await runMyCasesSweep(new Date("2027-05-04T17:00:00Z"))).toBe(0);
    } finally {
      console.error = error;
    }
    expect(errors).toEqual([]);
    // Four steps, each asking the seam (three for surgery, one for the anesthesia record).
    expect(asked.length).toBe(4);
  });
});

describe("POST routes that may only read (0A's open point)", () => {
  const importReq = (body: unknown) =>
    new Request("http://localhost/api/my-cases/import", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  test("the allow-list is the import route alone, each with its reason", () => {
    expect(Object.keys(READ_ONLY_BODY_ROUTES)).toEqual(["/api/my-cases/import"]);
    for (const why of Object.values(READ_ONLY_BODY_ROUTES)) expect(why.length).toBeGreaterThan(30);
  });

  test("surgery off: the gate lets the import route past (it decides after the body), no other POST", async () => {
    given({ surgery: false, beta: false });
    expect((await gate(importReq({}))).ok).toBe(true);
    expect((await gate(new Request("http://localhost/api/my-cases/import/", { method: "POST" }))).ok).toBe(true);
    expect((await gate(new Request("http://localhost/api/my-cases/import", { method: "PUT" }))).ok).toBe(false);
    expect((await gate(new Request("http://localhost/api/my-cases/cases", { method: "POST" }))).ok).toBe(false);
    expect((await gate(new Request("http://localhost/api/my-cases/importx", { method: "POST" }))).ok).toBe(false);
  });

  test("surgery off: a real import is refused with feature_off before anything is read", async () => {
    given({ surgery: false, beta: false });
    const res = await importRoute.POST(importReq({ missionId: null, rows: [{ mrn: "1" }], dryRun: false }) as never);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: moduleOffMessage("surgery"), code: "feature_off" });
  });

  test("surgeryOffResponse: null while surgery is on, the 403 body while it is off", async () => {
    given({ surgery: true, beta: false });
    expect(await surgeryOffResponse()).toBeNull();
    given({ surgery: false, beta: false });
    const off = await surgeryOffResponse();
    expect(off?.status).toBe(403);
    expect(await off?.json()).toEqual({ error: moduleOffMessage("surgery"), code: "feature_off" });
  });
});
