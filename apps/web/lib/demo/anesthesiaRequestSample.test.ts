// apps/web/lib/demo/anesthesiaRequestSample.test.ts
//
// The one request for anesthesia a demo starts with (anesthesiaRequestSample.ts): open, for
// later, held by nobody, with one line of history; the same rows on every run; and nothing in
// it that a request may not carry.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  REQUEST_REASONS,
  isOpenRequest,
  isUntakenRequest,
  requestToldWords,
  validateAnesthesiaRequest,
  LATER_TELLS_NOBODY,
} from "@firstline/shared/anesthesia";
import { SAMPLE_REQUEST_ASKED_HOURS_AGO, SAMPLE_REQUEST_REASON, anesthesiaRequestSample } from "./anesthesiaRequestSample";
import { SEED_VERSION, seedId } from "./seed";

const NOW = new Date("2027-01-02T10:30:00.000Z");
const PATIENT = seedId("patients", "a-made-up-patient");
const MISSION = seedId("missions", "a-made-up-mission");
const ASKER = { id: seedId("users", "a-made-up-surgeon"), name: "Made-up Surgeon" };
const input = (over: Partial<Parameters<typeof anesthesiaRequestSample>[0]> = {}) => ({
  id: seedId,
  patientId: PATIENT,
  missionId: MISSION,
  askedBy: ASKER,
  now: NOW,
  timeZone: "Asia/Amman",
  ...over,
});

describe("the demo's seeded request for anesthesia", () => {
  const seeded = anesthesiaRequestSample(input());

  test("is open, for later, with a day, and held by nobody", () => {
    const r = seeded.request;
    expect(isOpenRequest({ closedAt: r.closedAt })).toBe(true);
    expect(isUntakenRequest({ closedAt: r.closedAt, heldById: r.heldById, heldByName: r.heldByName })).toBe(true);
    expect(r.urgency).toBe("later");
    // The day after today, in the mission's time zone (12:30 in Amman on 2 Jan).
    expect(r.wantedOn).toBe("2027-01-03");
    expect(r.toldAgainAt).toBeNull();
    expect(r.caseId).toBeNull();
  });

  test("is a body the route would take, with a reason from the draft list", () => {
    const r = seeded.request;
    expect([...REQUEST_REASONS]).toContain(SAMPLE_REQUEST_REASON);
    expect(validateAnesthesiaRequest({ patientId: r.patientId, reason: r.reason, reasonOther: r.reasonOther, urgency: r.urgency, wantedOn: r.wantedOn })).toEqual({
      ok: true,
      value: { patientId: PATIENT, reason: SAMPLE_REQUEST_REASON, reasonOther: null, urgency: "later", wantedOn: "2027-01-03" },
    });
  });

  test("belongs to its patient and its mission's list, and names the seeded clinician who asked", () => {
    expect(seeded.request).toMatchObject({ patientId: PATIENT, missionId: MISSION, scopeKey: MISSION, askedById: ASKER.id, askedByName: ASKER.name });
  });

  test("later sends no notice: nobody is counted as told, and the card says so", () => {
    expect(seeded.request.recipientCount).toBe(0);
    expect(requestToldWords({ urgency: "later", recipientCount: 0, toldAgainAt: null }, { localStaff: false })).toBe(LATER_TELLS_NOBODY);
  });

  test("its history is one line, asked, by the asker, at the time it was asked", () => {
    expect(seeded.events).toHaveLength(1);
    expect(seeded.events[0]).toMatchObject({ requestId: seeded.request.id, what: "asked", byId: ASKER.id, byName: ASKER.name, toId: null, toName: null });
    expect((seeded.events[0].at as Date).getTime()).toBe((seeded.request.askedAt as Date).getTime());
    expect(NOW.getTime() - (seeded.request.askedAt as Date).getTime()).toBe(SAMPLE_REQUEST_ASKED_HOURS_AGO * 3_600_000);
  });

  test("the same rows on every run, and another patient gets another request", () => {
    expect(JSON.stringify(anesthesiaRequestSample(input()))).toBe(JSON.stringify(seeded));
    const other = anesthesiaRequestSample(input({ patientId: seedId("patients", "another-made-up-patient") }));
    expect(other.request.id).not.toBe(seeded.request.id);
    expect(other.events[0].id).not.toBe(seeded.events[0].id);
    // A later run keeps the ids and moves the times.
    const later = anesthesiaRequestSample(input({ now: new Date(NOW.getTime() + 86_400_000) }));
    expect(later.request.id).toBe(seeded.request.id);
    expect(later.request.wantedOn).toBe("2027-01-04");
  });

  test("carries nothing a request may not: no free text, no drug, no dose, no plan", () => {
    expect(seeded.request.reasonOther).toBeNull();
    const source = readFileSync(join(import.meta.dir, "anesthesiaRequestSample.ts"), "utf8");
    const code = source
      .split("\n")
      .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/*"))
      .join("\n");
    expect(code).not.toMatch(/\b(mg|ml|mcg|dose|drug|rate)\b/i);
    expect(code).not.toMatch(/from "@\/scripts|process\.env|randomUUID|Math\.random/);
  });

  test("the seed writes it, for a patient of the Amman mission with no case, and its version says the data changed", () => {
    const seed = readFileSync(join(import.meta.dir, "seed.ts"), "utf8");
    expect(seed).toContain("anesthesiaRequestSample({");
    expect(seed).toContain("t.anesthesiaRequests");
    expect(seed).toContain("t.anesthesiaRequestEvents");
    // The patient it is on is in none of the seeded case lists.
    const onPatient = /anesthesiaRequestSample\(\{[\s\S]*?patientId: byName\("([A-Za-z]+)"\)\.id/.exec(seed)?.[1];
    expect(onPatient).toBeTruthy();
    const myCases = /const mc = myCasesSample\(\{[\s\S]*?\n      \}\);/.exec(seed)?.[0] ?? "";
    expect(myCases.length).toBeGreaterThan(100);
    expect(myCases).not.toContain(`byName("${onPatient}")`);
    const sampleCase = /const sampleInput = \{[\s\S]*?\};/.exec(seed)?.[0] ?? "";
    expect(sampleCase).toContain("patientId: mahmoud.id");
    expect(onPatient).not.toBe("Mahmoud");
    expect(SEED_VERSION >= "2026-12-29.1").toBe(true);
  });
});
