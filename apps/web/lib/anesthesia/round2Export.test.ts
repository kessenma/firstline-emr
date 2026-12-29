// Anesthesia round 2 in a patient's export (round2Export.ts): drips and handoffs sit inside
// their own case, requests beside the cases; anonymous leaves out who.
import { describe, expect, test } from "bun:test";
import type { AnesthesiaRequestRow, CaseHandoffRow, CaseInfusionStepRow } from "@firstline/shared/anesthesia";
import { buildExportPayload } from "@/lib/export/chartPdf";
import type { ExportAnesthesiaCase } from "./export";
import { serializeAnesthesiaRequests, withRound2 } from "./round2Export";

const entry = {
  patientId: "p1",
  happenedAt: "2026-12-10T08:10:00.000Z",
  enteredAt: "2026-12-10T08:11:00.000Z",
  receivedAt: "2026-12-10T08:12:00.000Z",
  updatedAt: "2026-12-10T08:12:00.000Z",
  authorId: "u1",
  authorName: "Dr Made-up Author",
  deviceId: "device-made-up",
  uploadedById: "u2",
  status: "final",
  struckAt: null,
  struckById: null,
  struckByName: null,
  replaces: null,
  addendum: false,
};

const step = (id: string, caseId: string, over: Record<string, unknown> = {}) =>
  ({
    ...entry,
    id,
    caseId,
    infusionId: "i1",
    step: "start",
    drug: "Made-up drip",
    drugKey: null,
    strength: "1 mg/ml",
    route: "IV",
    rate: 20,
    rateUnit: "ml/h",
    total: null,
    totalUnit: null,
    totalSource: null,
    ...over,
  }) as unknown as CaseInfusionStepRow;

const handoff = (id: string, caseId: string) =>
  ({
    ...entry,
    id,
    caseId,
    wentTo: "ward",
    wentToLabel: "Ward B",
    wentToNote: "Awake, comfortable",
    receiverUserId: "u5",
    receiverName: "Nurse Made-up Receiver",
    receiverRole: "Ward nurse",
  }) as unknown as CaseHandoffRow;

const request = {
  id: "r1",
  patientId: "p1",
  missionId: null,
  scopeKey: "org",
  reason: "nerve_block",
  reasonOther: null,
  urgency: "now",
  wantedOn: null,
  askedById: "u6",
  askedByName: "Dr Made-up Asker",
  askedAt: "2026-12-10T07:00:00.000Z",
  heldById: "u1",
  heldByName: "Dr Made-up Author",
  heldSince: "2026-12-10T07:05:00.000Z",
  toldAgainAt: null,
  closedAt: "2026-12-10T08:00:00.000Z",
  closedById: "u1",
  closedByName: "Dr Made-up Author",
  closeReason: "case_made",
  caseId: "c1",
  recipientCount: 3,
  createdAt: "2026-12-10T07:00:00.000Z",
  updatedAt: "2026-12-10T08:00:00.000Z",
} as unknown as AnesthesiaRequestRow;

const cases = [{ case: { id: "c1" } }, { case: { id: "c2" } }] as unknown as ExportAnesthesiaCase[];
const rows = {
  infusionSteps: [step("s1", "c1"), step("s2", "c1", { step: "stop", total: 40, totalUnit: "ml", totalSource: "typed", status: "entered_in_error", struckByName: "Dr Made-up Striker", struckById: "u3" })],
  handoffs: [handoff("h1", "c2")],
  requests: [request],
};

describe("anesthesia round 2 in the patient's export", () => {
  test("full: each case carries its own drips and handoffs, struck ones included", () => {
    const [first, second] = withRound2(cases, rows, "full");
    expect(first.infusionSteps.map((s) => s.id)).toEqual(["s1", "s2"]);
    expect(first.infusionSteps[1]).toMatchObject({ status: "entered_in_error", total: 40, struckByName: "Dr Made-up Striker" });
    expect(first.handoffs).toEqual([]);
    expect(second.infusionSteps).toEqual([]);
    expect(second.handoffs[0]).toMatchObject({ wentToLabel: "Ward B", receiverName: "Nurse Made-up Receiver" });
  });

  test("a patient with no drip, handoff or request: empty lists, never a missing key", () => {
    for (const none of [null, undefined, { infusionSteps: [], handoffs: [] }]) {
      expect(withRound2(cases, none, "full").map((c) => [c.infusionSteps, c.handoffs])).toEqual([[[], []], [[], []]]);
    }
    expect(serializeAnesthesiaRequests(null, "full")).toEqual([]);
    expect(serializeAnesthesiaRequests(undefined, "anon")).toEqual([]);
  });

  test("anonymous: what was done and when stays; who goes", () => {
    const anon = withRound2(cases, rows, "anon");
    expect(anon[0].infusionSteps[0]).toMatchObject({ drug: "Made-up drip", rate: 20, rateUnit: "ml/h", happenedAt: entry.happenedAt });
    expect(anon[1].handoffs[0]).toMatchObject({ wentTo: "ward", wentToLabel: "Ward B", wentToNote: "Awake, comfortable" });
    expect(anon[1].handoffs[0]).toMatchObject({ receiverUserId: null, receiverName: null, receiverRole: null });
    const requests = serializeAnesthesiaRequests(rows.requests, "anon");
    expect(requests[0]).toMatchObject({ reason: "nerve_block", urgency: "now", closeReason: "case_made", caseId: "c1" });
    const text = JSON.stringify([anon, requests]);
    for (const who of ["Made-up Author", "Made-up Striker", "Made-up Receiver", "Made-up Asker", "device-made-up", "Ward nurse"]) {
      expect(text).not.toContain(who);
    }
    for (const id of ["u1", "u2", "u3", "u5", "u6"]) expect(text).not.toContain(`"${id}"`);
  });

  test("anonymous changes no row it was given", () => {
    const before = JSON.stringify(rows);
    withRound2(cases, rows, "anon");
    serializeAnesthesiaRequests(rows.requests, "anon");
    expect(JSON.stringify(rows)).toBe(before);
  });

  test("the kind of each case, the same with and without names; a case the loader has no kind for is sent as it is", () => {
    const kinds = { ...rows, caseKinds: [{ caseId: "c2", kind: "short" as const, shortKind: "line" as const }] };
    for (const mode of ["full", "anon"] as const) {
      const [first, second] = withRound2(cases, kinds, mode);
      expect(first.case).toEqual(cases[0].case);
      expect(second.case).toMatchObject({ id: "c2", kind: "short", shortKind: "line" });
    }
    // Without kinds (a caller that did not load them) every case is what it was.
    expect(withRound2(cases, rows, "full").map((c) => c.case)).toEqual(cases.map((c) => c.case));
  });

  test("paper pages: that they exist and when they were added, never the picture, with and without names", () => {
    const pages = {
      ...rows,
      paperPages: [
        { id: "m1", caseId: "c1", addedAt: "2026-12-10T09:00:00.000Z", contentType: "image/jpeg" },
        { id: "m2", caseId: "c1", addedAt: "2026-12-10T09:05:00.000Z", contentType: "application/pdf" },
        { id: "m9", caseId: "another-patients-case", addedAt: "2026-12-10T09:05:00.000Z", contentType: "image/jpeg" },
      ],
    };
    for (const mode of ["full", "anon"] as const) {
      const [first, second] = withRound2(cases, pages, mode);
      expect(first.paperPages).toEqual([
        { id: "m1", addedAt: "2026-12-10T09:00:00.000Z", contentType: "image/jpeg" },
        { id: "m2", addedAt: "2026-12-10T09:05:00.000Z", contentType: "application/pdf" },
      ]);
      expect(second.paperPages).toEqual([]);
      // No stored path, no address, no picture: the keys above are all there is.
      expect(Object.keys(first.paperPages[0]).sort()).toEqual(["addedAt", "contentType", "id"]);
      expect(JSON.stringify(first.paperPages)).not.toMatch(/url|http|patient-media|base64/i);
    }
    for (const none of [null, undefined, rows]) expect(withRound2(cases, none, "anon").map((c) => c.paperPages)).toEqual([[], []]);
  });

  test("anonymous leaves out who took over, and the full export keeps it", () => {
    expect(withRound2(cases, rows, "full")[1].handoffs[0]).toMatchObject({ receiverName: "Nurse Made-up Receiver" });
    const anon = withRound2(cases, rows, "anon")[1].handoffs[0];
    expect([anon.receiverUserId, anon.receiverName, anon.receiverRole, anon.authorName]).toEqual([null, null, null, ""]);
    // Where the patient went stays: it names a place, not a person.
    expect(anon.wentToLabel).toBe("Ward B");
  });

  test("the export payload: requests beside the cases, both there for a patient with neither", () => {
    const base = { patient: { id: "p1" }, medOrders: [], rxOrders: [], notes: [], telegramThread: null };
    const empty = buildExportPayload(base, "full");
    expect(empty.anesthesia).toEqual([]);
    expect(empty.anesthesiaRequests).toEqual([]);
    const full = buildExportPayload({ ...base, anesthesiaRound2: rows }, "full");
    expect(full.anesthesiaRequests).toEqual([request]);
    expect(buildExportPayload({ ...base, anesthesiaRound2: rows }, "anon").anesthesiaRequests[0].askedByName).toBe("");
  });
});
