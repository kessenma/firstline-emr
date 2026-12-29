#!/usr/bin/env bun
// apps/web/scripts/anesthesia-facts-snapshot.ts
//
// Prints what the anesthesia record's readers answer, for every case and for every patient who
// has a case or an assessment: the view model the web chart's case view and the printed page are
// drawn from (caseView), those two pages as they are drawn, the chart's list of cases, the
// assessments as shown, the clearances, the export, and what each read function of the record's
// service returns. Run it before and after a change that must change no answer and compare the
// two files (docs/features/anesthesia/round-2, Phase 0).
//
//   cd apps/web
//   DATABASE_URL=postgres://... bun scripts/anesthesia-facts-snapshot.ts --out before.txt
//   ... the change ...
//   DATABASE_URL=postgres://... bun scripts/anesthesia-facts-snapshot.ts --out after.txt
//   cmp before.txt after.txt && echo "no answer changed"
//
// The last line of each file is a digest of the lines above it: equal digests, equal files.
//
// It only reads. Every connection it opens is read-only (default_transaction_read_only), and it
// checks that before it asks the record anything; it starts no job and sends nothing. It is not
// one moment in time: run it on a database nobody is writing to. Two runs on such a database
// give the same file.
//
// Its output holds chart data (what was charted, and by whom): scratch and rehearsal databases
// only, and the file stays out of the repo. With --digests every answer is printed as its length
// and a digest, so the file holds ids, counts and digests only.
//
// Clock: every time is written on the UTC clock, whatever zone the computer is in. "Now" (the
// Missing list of a running case reads up to now) is --now, else the latest moment charted in
// the database.
//
// Each line is `<scope> <id> <what> <answer as JSON>`, object keys sorted, lists in the order
// the reader gave them. Patients and cases go by id.
//
// Left out: the two read functions that answer an access question (isOnCase, locateEntry), and
// listEntries by case, which getCaseRecord is made of.
//
// Options:
//   --out <file>   write the snapshot there instead of printing it
//   --now <iso>    the moment the record is read at
//   --digests      lengths and digests instead of the answers

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Before anything formats a time or opens a connection.
process.env.TZ = "UTC";
process.env.PGOPTIONS = [process.env.PGOPTIONS, "-c default_transaction_read_only=on"].filter(Boolean).join(" ");

function option(name: string): string | undefined {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : undefined;
}

/** Keys sorted, dates as ISO text: two answers that hold the same values print the same. */
function canonical(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(source)
        .sort()
        .map((key) => [key, canonical(source[key])]),
    );
  }
  return value;
}

const sha = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

/** What a reader answers, or that it threw and with which words. */
function attempt<T>(read: () => T): T | { threw: string } {
  try {
    return read();
  } catch (error) {
    return { threw: error instanceof Error ? error.message : String(error) };
  }
}

async function main(): Promise<number> {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set.");
    return 2;
  }
  if (new Date(0).getTimezoneOffset() !== 0) {
    console.error("The clock could not be set to UTC. Run it with TZ=UTC.");
    return 2;
  }

  // Loaded here, after the clock and the read-only setting are in place.
  const React = (await import("react")).default;
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { asc, eq, sql } = await import("drizzle-orm");
  const { VITAL_SIGNS } = await import("@firstline/shared/visits");
  const shared = await import("@firstline/shared/anesthesia");
  const { db } = await import("../db");
  const { getPool } = await import("../db/connection");
  const schema = await import("../db/schema");
  const service = await import("../lib/anesthesia/service");
  const clearance = await import("../lib/anesthesia/clearance");
  const { serializeAnesthesia } = await import("../lib/anesthesia/export");
  const { SHEET_WIDTH } = await import("../lib/anesthesia/pageLayout");
  const { getListItems } = await import("../lib/clinical/listItems");
  const { listObservations } = await import("../lib/visits/service");
  const { CaseRecordView } = await import("../components/patient-chart/anesthesia/CaseRecordView");
  const { AnesthesiaPrintSheet } = await import("../components/patient-chart/anesthesia/AnesthesiaPrintSheet");

  const handle = db as unknown as import("../lib/anesthesia/service").AnesthesiaDbOrTx;
  const digests = process.argv.includes("--digests");
  const lines: string[] = [];
  const put = (scope: string, id: string, what: string, answer: unknown) => {
    const text = JSON.stringify(canonical(answer)) ?? "null";
    lines.push(`${scope} ${id} ${what} ${digests ? `${text.length} ${sha(text)}` : text}`);
  };

  try {
    const readOnly = (await db.execute(sql`show transaction_read_only`)).rows[0] as { transaction_read_only?: string };
    if (readOnly?.transaction_read_only !== "on") {
      console.error("The connection is not read-only. Nothing was read.");
      return 2;
    }

    let nowIso = option("--now");
    if (!nowIso) {
      const latest = (
        await db.execute(sql`
          select max(t) as t from (
            select greatest(max(created_at), max(signed_at)) as t from surgical_cases
            union all select greatest(max(happened_at), max(entered_at)) from case_events
            union all select greatest(max(happened_at), max(entered_at)) from case_doses
            union all select greatest(max(happened_at), max(entered_at)) from case_fluids
            union all select greatest(max(happened_at), max(entered_at)) from case_readings
            union all select greatest(max(happened_at), max(entered_at)) from case_checklist
            union all select greatest(max(happened_at), max(entered_at)) from case_controlled_drugs
            union all select greatest(max(happened_at), max(entered_at)) from anesthesia_assessments
          ) charted`)
      ).rows[0] as { t: Date | string | null };
      nowIso = latest?.t ? new Date(latest.t).toISOString() : "2000-01-01T00:00:00.000Z";
    }
    const nowMs = Date.parse(nowIso);
    if (!Number.isFinite(nowMs)) {
      console.error("--now must be a date and time.");
      return 2;
    }

    // --- The organization's lists and setting ---
    const templates = await service.listTemplates(handle);
    const drugs = await service.listDrugs(handle);
    put("org", "-", "templates", templates);
    put("org", "-", "drugs", drugs);
    put("org", "-", "limitTable", await service.currentLimitTable(handle));
    put("org", "-", "clearanceSetting", await clearance.clearanceSetting());

    // --- Every patient with a case or an assessment ---
    const caseIds = (await db.select({ id: schema.surgicalCases.id }).from(schema.surgicalCases).orderBy(asc(schema.surgicalCases.id))).map(
      (r) => r.id,
    );
    const patientIds = [
      ...new Set([
        ...(await db.select({ id: schema.surgicalCases.patientId }).from(schema.surgicalCases)).map((r) => r.id),
        ...(await db.select({ id: schema.anesthesiaAssessments.patientId }).from(schema.anesthesiaAssessments)).map((r) => r.id),
      ]),
    ].sort();

    const chartOf = new Map<string, { weightKg: number | null; weightLine: string; allergyLine: string }>();
    const assessmentsOf = new Map<string, import("@firstline/shared/anesthesia").AnesthesiaAssessmentRow[]>();

    for (const patientId of patientIds) {
      const cases = await service.listCases(handle, patientId);
      put("patient", patientId, "cases", cases);
      put(
        "patient",
        patientId,
        "caseList",
        cases.map((c) => attempt(() => shared.caseListLine(c))),
      );

      const assessments = await service.listEntries(handle, "anesthesia_assessments", { patientId });
      assessmentsOf.set(patientId, assessments);
      const newest = shared.newestAssessment(assessments);
      put("patient", patientId, "assessments", assessments);
      put(
        "patient",
        patientId,
        "assessmentsShown",
        assessments.map((row) => ({
          id: row.id,
          newest: row.id === newest?.id,
          asa: shared.asaClassText(row),
          ready: shared.readyLine(row),
          lines: shared.assessmentLines(row),
        })),
      );
      put("patient", patientId, "anesthesiaReady", shared.isAnesthesiaReady(assessments));
      put("patient", patientId, "clearance", await clearance.patientClearance(patientId));

      // The weight and the allergies as the chart's Anesthesia section reads them.
      const [typed] = await db
        .select({ value: schema.patients.weightValue, unit: schema.patients.weightUnit })
        .from(schema.patients)
        .where(eq(schema.patients.id, patientId))
        .limit(1);
      const observations = await listObservations(db, patientId, {});
      const weight = shared.chartWeightOf(
        typed ?? null,
        observations.filter((o) => o.code === VITAL_SIGNS.weight.code),
      );
      const chart = {
        weightKg: weight?.kg ?? null,
        weightLine: shared.chartWeightLine(weight),
        allergyLine: shared.chartAllergyLine(await getListItems(db, patientId, {})),
      };
      chartOf.set(patientId, chart);
      put("patient", patientId, "chart", { weight, ...chart });

      // The export sends every case of the patient, oldest first (lib/export/loadChartPdf.ts).
      const oldestFirst = await db
        .select({ id: schema.surgicalCases.id })
        .from(schema.surgicalCases)
        .where(eq(schema.surgicalCases.patientId, patientId))
        .orderBy(asc(schema.surgicalCases.createdAt), asc(schema.surgicalCases.id));
      const records = [];
      for (const c of oldestFirst) {
        const record = await service.getCaseRecord(handle, c.id);
        if (record) records.push(record);
      }
      put("patient", patientId, "export.full", serializeAnesthesia(records, "full"));
      put("patient", patientId, "export.anon", serializeAnesthesia(records, "anon"));
    }

    // --- Every case ---
    for (const caseId of caseIds) {
      put("case", caseId, "row", await service.getCase(handle, caseId));
      const record = await service.getCaseRecord(handle, caseId);
      put("case", caseId, "record", record);
      if (!record) continue;
      const chart = chartOf.get(record.case.patientId) ?? { weightKg: null, weightLine: "", allergyLine: "" };
      // A reader that throws is an answer too: it is printed, and the other cases still are.
      const view = attempt(() =>
        shared.caseView({
          response: record,
          templates,
          drugs,
          patientAssessments: assessmentsOf.get(record.case.patientId) ?? [],
          weightKg: chart.weightKg,
          nowMs,
        }),
      );
      put("case", caseId, "view", view);
      if ("threw" in view) continue;
      put(
        "case",
        caseId,
        "screen",
        attempt(() =>
          renderToStaticMarkup(React.createElement(CaseRecordView, { view, weightLine: chart.weightLine, allergyLine: chart.allergyLine })),
        ),
      );
      put(
        "case",
        caseId,
        "print",
        attempt(() =>
          renderToStaticMarkup(
            React.createElement(AnesthesiaPrintSheet, {
              view,
              // The patient's name is not the record's to answer: the id stands in for it.
              patient: { name: record.case.patientId, recordNumber: null, born: null },
              weightLine: chart.weightLine,
              allergyLine: chart.allergyLine,
              organization: "-",
              printedAt: shared.dayAndClock(nowIso),
              width: SHEET_WIDTH,
              scale: 1,
            }),
          ),
        ),
      );
    }

    const head = [
      "# anesthesia facts snapshot",
      `# now ${nowIso}; clock UTC; ${caseIds.length} cases, ${patientIds.length} patients${digests ? "; digests only" : ""}`,
    ];
    const body = [...head, ...lines];
    const all = [...body, `# digest ${createHash("sha256").update(body.join("\n")).digest("hex")}`];

    const out = option("--out");
    if (out) {
      writeFileSync(resolve(out), `${all.join("\n")}\n`);
      console.error(`${all.length} lines written to ${resolve(out)}; ${all[all.length - 1]}`);
    } else {
      console.log(all.join("\n"));
    }
    return 0;
  } finally {
    await getPool()
      .end()
      .catch(() => {});
  }
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
