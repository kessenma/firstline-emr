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
const { gate } = await import("./my-cases/http");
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
