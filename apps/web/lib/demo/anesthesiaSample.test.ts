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
import { caseView, type CaseRecordResponse } from "@firstline/shared/anesthesia";
import { ANESTHESIA_BETA_NOTE, ANESTHESIA_BETA_PRINT_NOTE } from "@firstline/shared/beta-features";
import { AnesthesiaPrintSheet } from "@/components/patient-chart/anesthesia/AnesthesiaPrintSheet";
import { CaseRecordView } from "@/components/patient-chart/anesthesia/CaseRecordView";
import type {
  CaseChecklistRecord,
  CaseDoseRecord,
  CaseEventRecord,
  CaseFluidRecord,
  CaseReadingRecord,
  CaseStaffMember,
  SurgicalCase,
} from "@/db/schema";
import {
  toCaseRow,
  toChecklistRow,
  toDoseRow,
  toEventRow,
  toFluidRow,
  toReadingRow,
  toStaffRow,
} from "@/lib/anesthesia/rows";
import { KETAMINE_IV_MG_PER_KG, SAMPLE_DEVICE_ID, anesthesiaSampleCase, type AnesthesiaSample } from "./anesthesiaSample";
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
      for (const row of [...s.events, ...s.doses, ...s.fluids, ...s.readings, ...s.checklist]) {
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
    expect(Object.keys(sample()).sort()).toEqual(["checklist", "doses", "events", "fluids", "readings", "staff", "surgicalCase"]);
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
