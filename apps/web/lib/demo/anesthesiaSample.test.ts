// apps/web/lib/demo/anesthesiaSample.test.ts
//
// The signed, made-up case a demo server starts with (anesthesiaSample.ts), read the way the
// chart reads it: through the same row shapes the routes send and the shared view rules. No
// database: the rows are the ones the seed would insert.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import {
  AIRWAY_ITEMS,
  ASA_CLASS_OPTIONS,
  HISTORY_ITEMS,
  TECHNIQUES,
  WEB_DEVICE_ID,
  caseView,
  expectedDifficultAirway,
  isAnesthesiaReady,
  keyFacts,
  type AnesthesiaAssessmentRow,
  type CaseRecordResponse,
} from "@firstline/shared/anesthesia";
import { ANESTHESIA_BETA_NOTE, ANESTHESIA_BETA_PRINT_NOTE } from "@firstline/shared/beta-features";
import { AnesthesiaPrintSheet } from "@/components/patient-chart/anesthesia/AnesthesiaPrintSheet";
import { CaseRecordView } from "@/components/patient-chart/anesthesia/CaseRecordView";
import type {
  AnesthesiaAssessment,
  CaseChecklistRecord,
  CaseDoseRecord,
  CaseEventRecord,
  CaseFluidRecord,
  CaseReadingRecord,
  CaseStaffMember,
  SurgicalCase,
} from "@/db/schema";
import {
  toAssessmentRow,
  toCaseRow,
  toChecklistRow,
  toDoseRow,
  toEventRow,
  toFluidRow,
  toReadingRow,
  toStaffRow,
} from "@/lib/anesthesia/rows";
import { toHandoffRow } from "@/lib/anesthesia/round2Rows";
import {
  KETAMINE_IV_MG_PER_KG,
  SAMPLE_DEVICE_ID,
  anesthesiaSampleAssessment,
  anesthesiaSampleCase,
  anesthesiaSampleShortCase,
  type AnesthesiaSample,
} from "./anesthesiaSample";
import { seedId } from "./seed";

const WEIGHT_KG = 81.5;
const DAY = new Date("2026-12-17T15:20:00.000Z");
const SURGEON = { id: seedId("users", "omar"), name: "Omar Khalil" };
const PATIENT = seedId("patients", "a-made-up-patient");

const sample = (over: Partial<Parameters<typeof anesthesiaSampleCase>[0]> = {}): AnesthesiaSample =>
  anesthesiaSampleCase({
    id: seedId,
    patientId: PATIENT,
    weightKg: WEIGHT_KG,
    surgeon: SURGEON,
    missionId: null,
    hospital: "Sample Field Hospital",
    day: DAY,
    ...over,
  });

/** What the database adds to an inserted entry: the columns the seed leaves to their defaults. */
const stored = { status: "final", struckAt: null, struckById: null, struckByName: null, replaces: null, addendum: false } as const;

/** The seed's rows as GET /api/anesthesia/cases/{id} would send them. */
function response(s: AnesthesiaSample): CaseRecordResponse {
  return {
    case: toCaseRow(s.surgicalCase as SurgicalCase),
    staff: s.staff.map((r) => toStaffRow({ status: "final", struckAt: null, struckById: null, struckByName: null, ...r } as CaseStaffMember)),
    events: s.events.map((r) => toEventRow({ ...stored, ...r } as CaseEventRecord)),
    doses: s.doses.map((r) => toDoseRow({ ...stored, ...r } as CaseDoseRecord)),
    fluids: s.fluids.map((r) => toFluidRow({ ...stored, ...r } as CaseFluidRecord)),
    readings: s.readings.map((r) => toReadingRow({ ...stored, ...r } as CaseReadingRecord)),
    checklists: s.checklist.map((r) => toChecklistRow({ ...stored, ...r } as CaseChecklistRecord)),
    controlledDrugs: [],
    assessments: [],
  };
}

const view = (s = sample()) =>
  caseView({ response: response(s), templates: [], patientAssessments: [], weightKg: WEIGHT_KG, nowMs: Date.now() });

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const UUID_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const everyRow = (s: AnesthesiaSample) => [
  s.surgicalCase,
  ...s.staff,
  ...s.events,
  ...s.doses,
  ...s.fluids,
  ...s.readings,
  ...s.checklist,
  ...s.handoffs,
];

describe("the sample case: its rows", () => {
  test("one signed case of the patient, charted and signed on the surgeon's sign-in", () => {
    const { surgicalCase } = sample();
    expect(surgicalCase.patientId).toBe(PATIENT);
    expect(surgicalCase.status).toBe("signed");
    expect([surgicalCase.createdById, surgicalCase.chartingUserId, surgicalCase.signedById]).toEqual([SURGEON.id, SURGEON.id, SURGEON.id]);
    expect(surgicalCase.signedByName).toBe(SURGEON.name);
    expect(surgicalCase.staffingMode).toBe("surgeon_led");
    expect(surgicalCase.noSeparateWatcher).toBe(false);
    expect(surgicalCase.templateKey).toBe("ketamine");
    expect(surgicalCase.deviceId).toBe(SAMPLE_DEVICE_ID);
  });

  test("every row has a seed id, none twice, and two runs write the same rows", () => {
    const first = sample();
    const ids = everyRow(first).map((r) => r.id);
    for (const id of ids) expect(id).toMatch(UUID_V5);
    expect(new Set(ids).size).toBe(ids.length);
    expect(JSON.stringify(sample())).toBe(JSON.stringify(first));
    // Another patient gets another case, with no id in common.
    const other = everyRow(sample({ patientId: seedId("patients", "another-made-up-patient") })).map((r) => r.id);
    expect(other.filter((id) => ids.includes(id))).toEqual([]);
  });

  test("it runs from 07:00 UTC of its day, whatever the hour the seed ran at, and is signed within the hour", () => {
    for (const day of [DAY, new Date("2026-12-17T00:00:01.000Z"), new Date("2026-12-17T23:59:59.000Z")]) {
      const s = sample({ day });
      expect((s.surgicalCase.createdAt as Date).toISOString()).toBe("2026-12-17T07:00:00.000Z");
      expect((s.surgicalCase.signedAt as Date).toISOString()).toBe("2026-12-17T08:00:00.000Z");
      for (const row of [...s.events, ...s.doses, ...s.fluids, ...s.readings, ...s.checklist, ...s.handoffs]) {
        const at = (row.happenedAt as Date).getTime();
        expect(at).toBeGreaterThanOrEqual((s.surgicalCase.createdAt as Date).getTime());
        expect(at).toBeLessThan((s.surgicalCase.signedAt as Date).getTime());
        // Nothing was entered after the signature: no entry needs the addendum mark.
        expect((row.enteredAt as Date).getTime()).toBeLessThan((s.surgicalCase.signedAt as Date).getTime());
      }
    }
  });

  test("the people: the surgeon by account, the watcher by typed name", () => {
    const { staff } = sample();
    expect(staff.map((p) => [p.role, p.userId, p.name])).toEqual([
      ["surgeon", SURGEON.id, SURGEON.name],
      ["watcher", null, "Rami Sabbagh, nurse"],
    ]);
  });
});

describe("the sample case: doses", () => {
  const source = readFileSync(join(import.meta.dir, "anesthesiaSample.ts"), "utf8");
  const research = readFileSync(
    join(import.meta.dir, "..", "..", "..", "..", "docs", "features", "anesthesia", "research", "01-clinical.md"),
    "utf8",
  );
  const MSF_PAGE = "https://medicalguidelines.msf.org/en/viewport/EssDr/english/ketamine-injectable-16682848.html";

  test("at most three dose lines; here one", () => {
    expect(sample().doses.length).toBeLessThanOrEqual(3);
    expect(sample().doses).toHaveLength(1);
  });

  test("the one dose is the cited number applied to the weight on the chart", () => {
    const [dose] = sample().doses;
    expect([dose.drug, dose.drugKey, dose.unit, dose.route]).toEqual(["Ketamine", "ketamine", "mg", "IV"]);
    expect(dose.dose).toBe(KETAMINE_IV_MG_PER_KG * WEIGHT_KG);
    expect(dose.dose).toBe(163);
    // Another weight, another number: nothing is typed in by hand.
    expect(sample({ weightKg: 60 }).doses[0].dose).toBe(120);
  });

  test("the number is one the research file already cites, and the code names that source beside it", () => {
    expect(KETAMINE_IV_MG_PER_KG).toBe(2);
    expect(research).toContain(`MSF ketamine is ${KETAMINE_IV_MG_PER_KG} mg/kg IV`);
    expect(research).toContain(MSF_PAGE);
    const comment = source.split("export const KETAMINE_IV_MG_PER_KG")[0].split("/**").pop()!;
    expect(comment).toContain(MSF_PAGE);
    expect(comment).toContain("2 mg/kg IV");
    expect(comment).toContain("docs/features/anesthesia/research/01-clinical.md");
  });

  test("no other number in the file is a dose: only ketamine is charted, and no drug is seeded by name elsewhere", () => {
    const drugs = sample().doses.map((d) => d.drugKey);
    expect(drugs).toEqual(["ketamine"]);
    expect(source).not.toMatch(/mg\/kg IM|mcg/);
    // No controlled-drug line, no limit-table choice, no drug list and no template rows.
    // Round 2 adds one key, the handoff (where the patient went and who took over): a place and
    // a name, no drug and no number (held by "round 2 on the sample" below). No drip key.
    expect(Object.keys(sample()).sort()).toEqual(["checklist", "doses", "events", "fluids", "handoffs", "readings", "staff", "surgicalCase"]);
    expect(source).not.toMatch(/laLimitTables|la_limit_tables|drugList\b|caseTemplates/);
  });
});

describe("the sample case: what the chart shows at first sight", () => {
  const shown = view();

  test("eight rounds, five minutes apart but for one stretch", () => {
    const minutes = sample().readings.map((r) => ((r.happenedAt as Date).getTime() - Date.parse("2026-12-17T07:00:00.000Z")) / 60_000);
    expect(minutes).toEqual([5, 10, 15, 20, 25, 35, 40, 45]);
    for (const r of sample().readings) {
      expect([typeof r.pulse, typeof r.systolic, typeof r.diastolic, typeof r.spo2]).toEqual(["number", "number", "number", "number"]);
      expect(["yes", "no"]).toContain(r.respondsToVoice as string);
    }
  });

  test("the Missing list: the pause that was not done and the stretch without a round, nothing else", () => {
    const lines = shown.missing.map((m) => m.text);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe("Checklist pause 3 not done");
    expect(lines[1]).toMatch(/^No round for 10 min \(\d\d:\d\d to \d\d:\d\d\)$/);
  });

  test("the checklist pauses: two done with every item answered, the third not done", () => {
    expect(shown.pauses).toHaveLength(3);
    const html = text(renderToStaticMarkup(React.createElement(CaseRecordView, { view: shown, weightLine: "81.5 kg", allergyLine: "Allergy: Penicillin" })));
    const pauses = html.split("Checklist pauses")[1].split("Controlled drugs")[0];
    expect(pauses.match(/7 of 7 ticked/g)).toHaveLength(2);
    expect(pauses).toContain("Checklist pause 3 Before patient leaves operating room Not done.");
    expect(pauses).not.toContain("Not ticked:");
  });

  test("one struck entry beside the one that replaced it, and only the second is added up", () => {
    const struck = shown.entries.filter((e) => e.struck);
    expect(struck).toHaveLength(1);
    expect(struck[0].text).toContain("5000 ml");
    expect(struck[0].replacedBy?.text).toContain("500 ml");
    expect(shown.entries.filter((e) => e.corrects !== null)).toHaveLength(1);
    expect(shown.totals.fluids.map((f) => f.total)).toEqual(["500 ml"]);
    expect(shown.totals.drugs.map((d) => d.total)).toEqual(["163 mg"]);
  });

  test("the steps of a case with nothing cut: start, induction, end of surgery, handover, end", () => {
    const kinds = sample().events.map((e) => e.kind);
    expect(kinds).toEqual(["anesthesia_start", "induction", "note", "surgery_end", "handover", "anesthesia_end"]);
    expect(sample().surgicalCase.skippedSteps).toEqual(["incision", "tourniquet_up", "tourniquet_down"]);
    // No incision is charted, so the antibiotic reminder has nothing to say.
    expect(shown.missing.map((m) => m.key)).not.toContain("antibiotic");
  });

  test("the screen and the printed page take it as it is, with the beta mark", () => {
    const html = renderToStaticMarkup(React.createElement(CaseRecordView, { view: shown, weightLine: "81.5 kg", allergyLine: "Allergy: Penicillin" }));
    const screen = text(html);
    for (const part of [
      "Closed reduction and long leg cast, right tibia",
      "Signed",
      "Surgeon-led, with a watcher",
      "Watching the patient: Rami Sabbagh, nurse",
      "Ketamine 163 mg IV",
      ANESTHESIA_BETA_NOTE,
      `Signed by ${SURGEON.name}`,
    ]) {
      expect(screen).toContain(part);
    }
    expect(html.match(/data-entry-struck="yes"/g)).toHaveLength(1);
    const paper = text(
      renderToStaticMarkup(
        React.createElement(AnesthesiaPrintSheet, {
          view: shown,
          patient: { name: "Made-up Patient", recordNumber: null, born: null },
          weightLine: "81.5 kg",
          allergyLine: "Allergy: Penicillin",
          organization: "Firstline Demo Clinic",
          printedAt: "20 Dec 2026 10:00",
        }),
      ),
    );
    expect(paper).toContain("Ketamine (mg)");
    expect(paper).toContain(ANESTHESIA_BETA_PRINT_NOTE);
  });

  test("nothing in it reads as advice", () => {
    const words = JSON.stringify(sample()).toLowerCase();
    expect(words).not.toMatch(/should|recommend|advis|suggest|target|too (high|low)|maximum|limit/);
  });
});

describe("the assessment before", () => {
  const input = (over: Partial<Parameters<typeof anesthesiaSampleAssessment>[0]> = {}) => ({
    id: seedId,
    patientId: PATIENT,
    weightKg: WEIGHT_KG,
    surgeon: SURGEON,
    missionId: null,
    hospital: "Sample Field Hospital",
    day: DAY,
    ...over,
  });
  const seeded = anesthesiaSampleAssessment(input());
  /** The seed's row as GET /api/anesthesia/assessments would send it. */
  const asRow = (r = seeded): AnesthesiaAssessmentRow =>
    toAssessmentRow({ status: "final", struckAt: null, struckById: null, struckByName: null, replaces: null, demoSpace: null, ...r } as AnesthesiaAssessment);
  const source = readFileSync(join(import.meta.dir, "anesthesiaSample.ts"), "utf8");

  test("one row of the same patient, with a seed id of its own, the same on every run", () => {
    expect(seeded.patientId).toBe(PATIENT);
    expect(seeded.id).toMatch(UUID_V5);
    expect(everyRow(sample()).map((r) => r.id)).not.toContain(seeded.id);
    expect(JSON.stringify(anesthesiaSampleAssessment(input()))).toBe(JSON.stringify(seeded));
    expect(anesthesiaSampleAssessment(input({ patientId: seedId("patients", "another-made-up-patient") })).id).not.toBe(seeded.id);
  });

  test("it belongs to the patient, was written on the web before the case, by the surgeon who charted", () => {
    expect(seeded.caseId).toBeNull();
    expect(seeded.deviceId).toBe(WEB_DEVICE_ID);
    expect([seeded.authorId, seeded.authorName]).toEqual([SURGEON.id, SURGEON.name]);
    for (const day of [DAY, new Date("2026-12-17T00:00:01.000Z"), new Date("2026-12-17T23:59:59.000Z")]) {
      const row = anesthesiaSampleAssessment(input({ day }));
      expect((row.happenedAt as Date).toISOString()).toBe("2026-12-17T06:00:00.000Z");
      expect((row.happenedAt as Date).getTime()).toBeLessThan((sample({ day }).surgicalCase.createdAt as Date).getTime());
    }
  });

  test("every answer is one of the form's own options", () => {
    expect(ASA_CLASS_OPTIONS.map((o) => o.value)).toContain(seeded.asaClass as number);
    const airway = seeded.airway as Record<string, string>;
    for (const [key, value] of Object.entries(airway)) {
      const item = AIRWAY_ITEMS.find((i) => i.key === key);
      expect(`${key}: ${item?.options.some((o) => o.value === value)}`).toBe(`${key}: true`);
    }
    const history = seeded.history as Record<string, string>;
    for (const [key, value] of Object.entries(history)) {
      expect(`${key}: ${HISTORY_ITEMS.some((i) => i.key === key) && ["yes", "no"].includes(value)}`).toBe(`${key}: true`);
    }
    expect(TECHNIQUES).toContain(seeded.plan as string);
    // The plan is the technique the case was then done with.
    expect(seeded.plan).toBe(sample().surgicalCase.technique);
  });

  test("an ASA class, two airway findings that are not normal, two history items answered yes, the airway question answered", () => {
    const facts = keyFacts([asRow()]);
    expect(facts.asa).toBe("II");
    expect(facts.airway.map((f) => f.text)).toEqual(["Mallampati II", "Teeth missing"]);
    expect(facts.history.map((f) => f.text)).toEqual(["Asthma or lung disease", "Smokes"]);
    expect(expectedDifficultAirway(asRow())).toBe("no");
    expect(facts.line).toBe("ASA II · Mallampati II · Teeth missing · Asthma or lung disease · Smokes");
  });

  test("it says Ready, so the case that follows is a case of a patient who was assessed", () => {
    expect(seeded.ready).toBe(true);
    expect(seeded.consentNoted).toBe(true);
    expect(isAnesthesiaReady([asRow()])).toBe(true);
  });

  test("it carries no dose, no drug and no fasting time", () => {
    expect([seeded.lastSolidsAt, seeded.lastClearFluidsAt, seeded.note]).toEqual([null, null, null]);
    const body = source.split("export function anesthesiaSampleAssessment")[1].split("export function anesthesiaSampleCase")[0];
    expect(body).not.toMatch(/\bmg\b|\bml\b|dose|drug|ketamine/i);
    expect(JSON.stringify(seeded)).not.toMatch(/ketamine|\bmg\b/i);
  });

  test("the open case shows its key facts under the header and on the printed page", () => {
    const shown = caseView({ response: response(sample()), templates: [], patientAssessments: [asRow()], weightKg: WEIGHT_KG, nowMs: Date.now() });
    expect(shown.assessment?.id).toBe(seeded.id);
    const screen = text(renderToStaticMarkup(React.createElement(CaseRecordView, { view: shown, weightLine: "81.5 kg", allergyLine: "Allergy: Penicillin" })));
    expect(screen).toContain("Key facts from the assessment ASA II · Mallampati II · Teeth missing · Asthma or lung disease · Smokes");
    expect(screen).toContain("Airway expected to be difficult: no");
    const paper = text(
      renderToStaticMarkup(
        React.createElement(AnesthesiaPrintSheet, {
          view: shown,
          patient: { name: "Made-up Patient", recordNumber: null, born: null },
          weightLine: "81.5 kg",
          allergyLine: "Allergy: Penicillin",
          organization: "Firstline Demo Clinic",
          printedAt: "20 Dec 2026 10:00",
        }),
      ),
    );
    expect(paper).toContain("Key facts from the assessment: ASA II · Mallampati II · Teeth missing · Asthma or lung disease · Smokes");
  });

  test("the case's own rows are what they were: the assessment is a row beside them", () => {
    expect(Object.keys(sample()).sort()).toEqual(["checklist", "doses", "events", "fluids", "handoffs", "readings", "staff", "surgicalCase"]);
    expect(sample().doses).toHaveLength(1);
  });
});

describe("round 2 on the sample: where the patient went, and a short case", () => {
  const source = readFileSync(join(import.meta.dir, "anesthesiaSample.ts"), "utf8");
  const research = readFileSync(
    join(import.meta.dir, "..", "..", "..", "..", "docs", "features", "anesthesia", "research", "01-clinical.md"),
    "utf8",
  );
  const input = (over: Partial<Parameters<typeof anesthesiaSampleCase>[0]> = {}) => ({
    id: seedId,
    patientId: PATIENT,
    weightKg: WEIGHT_KG,
    surgeon: SURGEON,
    missionId: null,
    hospital: "Sample Field Hospital",
    day: DAY,
    ...over,
  });
  const short = (over: Partial<Parameters<typeof anesthesiaSampleCase>[0]> = {}) => anesthesiaSampleShortCase(input(over));
  /** The short case as GET /api/anesthesia/cases/{id} would send it. */
  const shortResponse = (): CaseRecordResponse => {
    const s = short();
    return {
      case: { ...toCaseRow(s.surgicalCase as SurgicalCase), kind: "short", shortKind: s.surgicalCase.shortKind },
      staff: [],
      events: s.events.map((r) => toEventRow({ ...stored, ...r } as CaseEventRecord)),
      doses: [],
      fluids: [],
      readings: [],
      checklists: [],
      controlledDrugs: [],
      assessments: [],
      infusionSteps: [],
      handoffs: [],
    } as CaseRecordResponse;
  };

  test("one handoff on the signed case: the recovery area, and a nurse without an account, charted before the signature", () => {
    const { handoffs, surgicalCase } = sample();
    expect(handoffs).toHaveLength(1);
    const [h] = handoffs;
    expect([h.wentTo, h.wentToLabel, h.wentToNote]).toEqual(["recovery_area", "Recovery area", null]);
    expect([h.receiverUserId, h.receiverName, h.receiverRole]).toEqual([null, "Hala Yacoub", "recovery nurse"]);
    expect([h.caseId, h.patientId, h.authorId]).toEqual([surgicalCase.id, PATIENT, SURGEON.id]);
    expect((h.happenedAt as Date).toISOString()).toBe("2026-12-17T07:46:00.000Z");
    // A place and a name: no number and no drug is in the row.
    expect(Object.values(h).filter((v) => typeof v === "number")).toEqual([]);
  });

  test("the chart reads it under After the case, on screen and on the printed page", () => {
    const s = sample();
    const res = { ...response(s), handoffs: s.handoffs.map((r) => toHandoffRow({ ...stored, ...r } as never)), infusionSteps: [] } as CaseRecordResponse;
    const shown = caseView({ response: res, templates: [], patientAssessments: [], weightKg: WEIGHT_KG, nowMs: Date.now() });
    const line = "07:46 Went to Recovery area. Taken over by Hala Yacoub, recovery nurse.";
    expect(text(renderToStaticMarkup(React.createElement(CaseRecordView, { view: shown, weightLine: "81.5 kg", allergyLine: "Allergy: Penicillin" })))).toContain(line);
    const paper = text(
      renderToStaticMarkup(
        React.createElement(AnesthesiaPrintSheet, {
          view: shown,
          patient: { name: "Made-up Patient", recordNumber: null, born: null },
          weightLine: "81.5 kg",
          allergyLine: "Allergy: Penicillin",
          organization: "Firstline Demo Clinic",
          printedAt: "20 Dec 2026 10:00",
        }),
      ),
    );
    expect(paper).toContain(line);
    // The handoff adds no line to the Missing list and no total: both are what they were.
    expect(shown.missing).toEqual(view(s).missing);
    expect(shown.totals).toEqual(view(s).totals);
  });

  test("one signed short case of the same patient, a line placed, forty minutes before the signed case", () => {
    const { surgicalCase } = short();
    expect([surgicalCase.kind, surgicalCase.shortKind, surgicalCase.operation]).toEqual(["short", "line", "Line placement"]);
    expect([surgicalCase.patientId, surgicalCase.status]).toEqual([PATIENT, "signed"]);
    expect([surgicalCase.createdById, surgicalCase.signedById]).toEqual([SURGEON.id, SURGEON.id]);
    expect((surgicalCase.createdAt as Date).toISOString()).toBe("2026-12-17T06:20:00.000Z");
    expect((surgicalCase.signedAt as Date).getTime()).toBeLessThan((sample().surgicalCase.createdAt as Date).getTime());
    // What the route stores for a short case: nothing of an operation's setup, started when made.
    expect([surgicalCase.staffingMode, surgicalCase.monitors, surgicalCase.templateKey, surgicalCase.technique]).toEqual([null, null, "", ""]);
    expect(surgicalCase.startedAt).toEqual(surgicalCase.createdAt);
    expect(surgicalCase.endedAt).toEqual(surgicalCase.signedAt);
    expect(surgicalCase.id).not.toBe(sample().surgicalCase.id);
    expect(String(surgicalCase.id)).toMatch(UUID_V5);
  });

  test("it is listed under the day it was made on the list's clock, and UTC without one", () => {
    expect(short().surgicalCase.plannedOn).toBe("2026-12-17");
    // Made at 06:20 UTC: still the same day in Amman, the day before on a clock far west.
    expect(short({ timeZone: "Asia/Amman" }).surgicalCase.plannedOn).toBe("2026-12-17");
    expect(short({ timeZone: "Pacific/Honolulu" }).surgicalCase.plannedOn).toBe("2026-12-16");
  });

  test("a start, a note and an end, and nothing else: no dose, no fluid, no reading, no drip", () => {
    const s = short();
    expect(Object.keys(s).sort()).toEqual(["events", "surgicalCase"]);
    expect(s.events.map((e) => e.kind)).toEqual(["anesthesia_start", "note", "anesthesia_end"]);
    expect(s.events.every((e) => e.caseId === s.surgicalCase.id && UUID_V5.test(String(e.id)))).toBe(true);
    expect(JSON.stringify(short())).toBe(JSON.stringify(s));
    for (const e of s.events) {
      expect((e.happenedAt as Date).getTime()).toBeGreaterThanOrEqual((s.surgicalCase.createdAt as Date).getTime());
      expect((e.enteredAt as Date).getTime()).toBeLessThan((s.surgicalCase.signedAt as Date).getTime());
    }
    // The note is words: no digit in it.
    expect(s.events[1].detail).not.toMatch(/[0-9]/);
  });

  test("its Missing list is empty, and the chart draws the short layout", () => {
    const shown = caseView({ response: shortResponse(), templates: [], patientAssessments: [], weightKg: WEIGHT_KG, nowMs: Date.now() });
    expect(shown.missing).toEqual([]);
    const html = renderToStaticMarkup(React.createElement(CaseRecordView, { view: shown, weightLine: "81.5 kg", allergyLine: "Allergy: Penicillin" }));
    expect(text(html)).toContain("Short case Line placement");
    expect(text(html)).toContain("Note: Line placed in the left forearm and flushed");
    expect(text(html)).toContain(ANESTHESIA_BETA_NOTE);
    expect(html).not.toContain("data-anesthesia-page");
  });

  test("no drip is seeded, because the cited page gives no rate; the research file quotes it", () => {
    expect(source).not.toMatch(/caseInfusionSteps|case_infusion_steps|infusionSteps|rateUnit|ml\/h/);
    expect(source).toContain("NO drip is seeded");
    const MSF_PAGE = "https://medicalguidelines.msf.org/en/viewport/EssDr/english/ketamine-injectable-16682848.html";
    const line = research.split("\n").find((l) => l.includes("**No infusion rate**"))!;
    expect(line).toContain(MSF_PAGE);
    expect(line).toContain("“250 mg in 5 ml ampoule (50 mg/ml) for IM, IV injection or infusion”");
    expect(line).toContain("“IV: 0.5 to 1 mg/kg depending on recovery signs (approximately every 15 minutes)”");
  });
});
