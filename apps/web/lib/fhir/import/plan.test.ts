import { describe, expect, test } from "bun:test";
import type { FhirResource } from "fhir/r4";
import type { ImportContext } from "../jobs/types";
import { ICD10_CM, SNOMED } from "../systems";
import { NO_KNOWN_ALLERGIES } from "@firstline/shared/clinical";
import { normalizeCodeSystem, pickCoding } from "./codes";
import {
  chooseSourceSystem,
  FILE_SOURCE_SYSTEM,
  identifierSystem,
  importedRowId,
  linkKey,
} from "./ids";
import { isFirstlineNoteDocument, mapResource } from "./mapResource";
import { summaryFileName } from "../send/summary";
import type { ListItemIntent, PatientIntent } from "./mappers/shared";
import { UNNAMED_SURGERY_TEXT } from "./mappers/procedure";
import {
  emptyFacts,
  existingChartLabel,
  ImportPlanner,
  incomingPatientLabel,
  isRecordWrite,
  nameDobKey,
  phaseOf,
  planImport,
  type PlanFacts,
  type PlannedWrite,
} from "./plan";
import {
  FIXTURE_EXPECT,
  FIXTURE_FOLDERS,
  FIXTURE_PATIENT_WORDS,
  fixtureNdjson,
  unknownCodesBundle,
} from "./testSupport";

const ctx: ImportContext = {
  serverUrl: "https://emr.example.org",
  now: () => new Date("2026-12-13T12:00:00Z"),
  sourceSystem: "urn:firstline:fhir-file",
};
const JOB = "11111111-2222-4333-8444-555555555555";
const SOURCE = ctx.sourceSystem;

function resourcesOf(folder: (typeof FIXTURE_FOLDERS)[number]): FhirResource[] {
  return fixtureNdjson(folder)
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

function bundleResources(): FhirResource[] {
  return unknownCodesBundle().entry.map((e) => e.resource as FhirResource);
}

const items = (writes: PlannedWrite[]) =>
  writes.filter(
    (w): w is Extract<PlannedWrite, { op: "create_item" }> =>
      w.op === "create_item",
  );

/** Facts as they'd be after `writes` were applied by job `jobId`. */
function factsAfter(
  writes: PlannedWrite[],
  jobId: string,
  edited = new Set<string>(),
): PlanFacts {
  const facts = emptyFacts();
  for (const w of writes) {
    if (w.op === "create_patient" || w.op === "link_patient") {
      facts.links.set(linkKey("Patient", w.externalId), {
        localId: w.localId,
        createdByJobId: jobId,
        localExists: true,
        editedHere: edited.has(w.localId),
      });
    } else if (isRecordWrite(w)) {
      facts.links.set(linkKey(w.resourceType, w.externalId), {
        localId: w.localId,
        createdByJobId: jobId,
        localExists: true,
        editedHere: edited.has(w.localId),
      });
      if (w.op === "create_encounter")
        facts.encounterRows.set(w.localId, { patientId: w.patientId, startAt: w.encounter.startAt });
    } else if (w.op === "create_practitioner") {
      facts.practitioners.set(w.sourceId, {
        id: w.rowId,
        name: w.name,
        createdByJobId: jobId,
      });
    }
  }
  return facts;
}

describe("codes", () => {
  test("every ICD-10 spelling is stored as ICD-10-CM", () => {
    for (const system of [
      "http://hl7.org/fhir/sid/icd-10-cm",
      "http://hl7.org/fhir/sid/icd-10",
      "urn:oid:2.16.840.1.113883.6.90",
      "2.16.840.1.113883.6.90",
    ]) {
      expect(normalizeCodeSystem(system)).toBe(ICD10_CM);
    }
    expect(normalizeCodeSystem("http://example.org/local")).toBe(
      "http://example.org/local",
    );
  });

  test("data-absent codings are not codes; ICD-10 preferred over SNOMED", () => {
    expect(
      pickCoding({
        coding: [
          {
            system: "http://terminology.hl7.org/CodeSystem/data-absent-reason",
            code: "unknown",
          },
        ],
      }),
    ).toBeNull();
    expect(
      pickCoding({
        coding: [
          { system: SNOMED, code: "38341003" },
          { system: "2.16.840.1.113883.6.90", code: "I10", display: "" },
        ],
      }),
    ).toEqual({ codeSystem: ICD10_CM, code: "I10", codeDisplay: null });
  });
});

describe("incoming mappers", () => {
  test("8.6.0 problems: code.text only, no code, no warning per row", () => {
    const conditions = resourcesOf("openemr-8.6.0").filter(
      (r) => r.resourceType === "Condition",
    );
    const mapped = conditions.map((r) => mapResource(r, ctx) as ListItemIntent);
    expect(
      mapped.every((m) => m.kind === "list_item" && m.item.kind === "problem"),
    ).toBe(true);
    expect(
      mapped.every(
        (m) =>
          m.item.code == null && m.warnings.length === 0 && !m.notes?.length,
      ),
    ).toBe(true);
    expect(
      mapped.find((m) => m.item.text === "Essential hypertension")?.item
        .startDate,
    ).toBe("2019-06-01");
  });

  test("7.0.x problems: bare-OID ICD-10 stored as ICD-10-CM; text from the code until named", () => {
    const conditions = resourcesOf("openemr-7.0.x").filter(
      (r) => r.resourceType === "Condition",
    );
    const all = conditions.map((r) => mapResource(r, ctx));
    const mapped = all.filter(
      (m): m is ListItemIntent => m.kind === "list_item",
    );
    expect(mapped.length).toBe(11);
    expect(mapped.every((m) => m.item.codeSystem === ICD10_CM)).toBe(true);
    // The other 9 carry neither a code nor a text (V8).
    expect(
      all.filter((m) => m.kind === "skip" && m.reason === "no_text").length,
    ).toBe(9);
    const i10 = mapped.find((m) => m.item.code === "I10")!;
    expect(i10.textFromCode).toBe(true);
    expect(i10.item.text).toBe("I10");
  });

  test("allergies: OpenEMR's title comes from the narrative; data-absent code dropped", () => {
    const allergy = resourcesOf("openemr-8.6.0").find(
      (r) => r.resourceType === "AllergyIntolerance",
    )!;
    const m = mapResource(allergy, ctx) as ListItemIntent;
    expect(m.item).toMatchObject({
      kind: "allergy",
      text: "Penicillin",
      code: null,
      status: "active",
    });
  });

  test("no known allergies: HL7 IPS code and SNOMED 716186003 both become the reserved row", () => {
    for (const coding of [
      {
        system: "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips",
        code: "no-known-allergies",
      },
      { system: SNOMED, code: "716186003", display: "No known allergy" },
    ]) {
      const m = mapResource(
        {
          resourceType: "AllergyIntolerance",
          id: "nka",
          patient: { reference: "Patient/p" },
          code: { coding: [coding] },
        },
        ctx,
      ) as ListItemIntent;
      expect(m.item).toMatchObject({
        text: NO_KNOWN_ALLERGIES.text,
        code: NO_KNOWN_ALLERGIES.code,
        codeSystem: NO_KNOWN_ALLERGIES.codeSystem,
      });
    }
  });

  test("surgeries without a name keep their date under a placeholder, with a report note", () => {
    const procedure = resourcesOf("openemr-8.6.0").find(
      (r) => r.resourceType === "Procedure",
    )!;
    const m = mapResource(procedure, ctx) as ListItemIntent;
    expect(m.item).toMatchObject({
      kind: "surgery",
      text: UNNAMED_SURGERY_TEXT,
      startDate: "1989-06-15",
    });
    expect(m.notes?.length).toBe(1);
  });

  test("medicines: active stays active, anything else inactive; dose text kept", () => {
    const base = {
      resourceType: "MedicationRequest" as const,
      intent: "plan" as const,
      subject: { reference: "Patient/p" },
      medicationCodeableConcept: { text: "Drug" },
      dosageInstruction: [{ text: "1 tab" }],
    };
    const active = mapResource(
      { ...base, id: "m1", status: "active" },
      ctx,
    ) as ListItemIntent;
    const stopped = mapResource(
      { ...base, id: "m2", status: "stopped" },
      ctx,
    ) as ListItemIntent;
    expect(active.item).toMatchObject({ status: "active", doseText: "1 tab" });
    expect(stopped.item.status).toBe("inactive");
  });

  test("entered-in-error, refuted and not-done records are skipped with a reason", () => {
    const skipped = [
      mapResource(
        {
          resourceType: "Condition",
          id: "c",
          subject: { reference: "Patient/p" },
          code: { text: "x" },
          verificationStatus: { coding: [{ code: "entered-in-error" }] },
        },
        ctx,
      ),
      mapResource(
        {
          resourceType: "AllergyIntolerance",
          id: "a",
          patient: { reference: "Patient/p" },
          code: { text: "x" },
          verificationStatus: { coding: [{ code: "refuted" }] },
        },
        ctx,
      ),
      mapResource(
        {
          resourceType: "Procedure",
          id: "s",
          status: "not-done",
          subject: { reference: "Patient/p" },
        },
        ctx,
      ),
      mapResource(
        {
          resourceType: "MedicationRequest",
          id: "m",
          status: "entered-in-error",
          intent: "plan",
          subject: { reference: "Patient/p" },
        },
        ctx,
      ),
    ];
    expect(skipped.map((s) => (s.kind === "skip" ? s.reason : s.kind))).toEqual(
      ["entered_in_error", "refuted", "not_done", "entered_in_error"],
    );
  });

  test("a Firstline summary copy coming back is recognised by file name (Q17)", () => {
    const doc = (title: string) =>
      ({ resourceType: "DocumentReference", id: "d1", status: "current", content: [{ attachment: { title } }] }) as never;
    expect(isFirstlineNoteDocument(doc(summaryFileName(new Date("2026-12-13T10:00:00Z"), 3)))).toBe(true);
    expect(isFirstlineNoteDocument(doc("Firstline summary 2026-12-13 v1.txt"))).toBe(true);
    expect(isFirstlineNoteDocument(doc("Summary from the clinic.txt"))).toBe(false);
    expect(mapResource(doc("Firstline summary 2026-12-13 v2.txt"), ctx)).toEqual(
      expect.objectContaining({ kind: "skip", reason: "sent_from_firstline" }),
    );
  });

  test("Firstline's own notes coming back are recognised by file name", () => {
    const docs = resourcesOf("openemr-8.6.0").filter(
      (r) => r.resourceType === "DocumentReference",
    );
    expect(docs.length).toBe(2);
    expect(docs.every((d) => isFirstlineNoteDocument(d as never))).toBe(true);
    expect(docs.map((d) => mapResource(d, ctx))).toEqual(
      docs.map((d) =>
        expect.objectContaining({
          kind: "skip",
          reason: "sent_from_firstline",
          externalId: d.id,
        }),
      ),
    );
  });

  test("patient: OpenEMR record number kept as identifier; gender and year-only DOB per mapping", () => {
    const patient = resourcesOf("openemr-8.6.0").find(
      (r) => r.resourceType === "Patient",
    )!;
    const m = mapResource(patient, ctx) as PatientIntent;
    expect(m.fields).toMatchObject({
      firstName: "Amira",
      lastName: "Haddad",
      dob: "1984-03-12",
      gender: "Female",
    });
    expect(m.identifiers).toEqual([
      {
        system: "http://terminology.hl7.org/CodeSystem/v2-0203",
        value: "FLT-0001",
      },
    ]);

    const unknown = mapResource(bundleResources()[0], ctx) as PatientIntent;
    expect(unknown.fields).toMatchObject({ gender: null, dob: null });
    expect(unknown.warnings).toEqual([
      "Date of birth has only year precision; left empty.",
    ]);
    const other = mapResource(
      { resourceType: "Patient", id: "o", gender: "other" },
      ctx,
    ) as PatientIntent;
    expect(other.fields.gender).toBe("Other");
  });

  test("unknown code systems are kept as sent", () => {
    const mapped = bundleResources().map((r) => mapResource(r, ctx));
    const codes = mapped
      .filter((m): m is ListItemIntent => m.kind === "list_item")
      .map((m) => [
        m.resourceType,
        m.item.codeSystem,
        m.item.code,
        m.item.codeDisplay,
        m.item.text,
      ]);
    expect(codes).toEqual([
      [
        "Condition",
        "http://example.org/fhir/CodeSystem/local-problems",
        "LP-77",
        "Local problem seventy-seven",
        "Local problem seventy-seven",
      ],
      [
        "Condition",
        SNOMED,
        "38341003",
        "Hypertensive disorder",
        "Hypertensive disorder",
      ],
      [
        "AllergyIntolerance",
        "urn:oid:1.2.3.4.5",
        "X1",
        "Made-up allergen",
        "Made-up allergen",
      ],
      [
        "MedicationStatement",
        "http://example.org/drugs",
        "D-9",
        "Made-up drug 9 mg",
        "Made-up drug 9 mg",
      ],
      [
        "FamilyMemberHistory",
        "http://example.org/fh",
        "F1",
        "Made-up family condition",
        "Made-up family condition",
      ],
    ]);
  });
});

describe("planImport", () => {
  for (const folder of FIXTURE_FOLDERS) {
    const expected = FIXTURE_EXPECT[folder];
    const resources = resourcesOf(folder);

    test(`${folder}: first run creates ${expected.patients} patients and ${expected.items} items`, () => {
      const { writes, report } = planImport(resources, emptyFacts(), ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "apply",
      });
      expect(writes.filter((w) => w.op === "create_patient").length).toBe(
        expected.patients,
      );
      expect(items(writes).length).toBe(expected.items);
      expect(writes.filter((w) => w.op === "create_encounter").length).toBe(expected.visits);
      expect(writes.filter((w) => w.op === "create_observation").length).toBe(expected.observations);
      expect(report.byType.Patient.new).toBe(expected.patients);
      for (const [type, n] of Object.entries(expected.byType))
        expect(report.byType[type].new).toBe(n);
      expect(report.byType.Encounter.new).toBe(expected.visits);
      expect(report.byType.Observation.new).toBe(expected.observations);
      expect(
        Object.fromEntries(report.byType.Observation.skipped.map((r) => [r.code, r.count])),
      ).toEqual(expected.observationsSkipped);
      expect(report.notTaken).toEqual(expected.notTaken);
      expect(report.byType.DocumentReference.skipped).toEqual([
        { code: "sent_from_firstline", message: expect.any(String), count: 2 },
      ]);
      // Patients come before their records; every item points at a planned patient.
      const patientIds = new Set(
        writes
          .filter((w) => w.op === "create_patient")
          .map((w) => (w as { localId: string }).localId),
      );
      expect(
        writes.filter(isRecordWrite).every((w) => patientIds.has(w.patientId)),
      ).toBe(true);
      // Visits come before what points at them; every visit link stays on its own patient.
      const visits = new Map(
        writes
          .filter((w) => w.op === "create_encounter")
          .map((w) => [w.localId, (w as { patientId: string }).patientId]),
      );
      for (const w of writes) {
        if (w.op !== "create_observation" || !w.encounterId) continue;
        expect(visits.get(w.encounterId)).toBe(w.patientId);
      }
      expect(writes.findIndex((w) => w.op === "create_observation")).toBeGreaterThan(
        writes.findLastIndex((w) => w.op === "create_encounter"),
      );
      expect(writes.findIndex((w) => w.op === "create_item")).toBeGreaterThan(
        writes.findLastIndex((w) => w.op === "create_patient"),
      );
    });

    test(`${folder}: second run (links in place) creates nothing`, () => {
      const first = planImport(resources, emptyFacts(), ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "apply",
      });
      const second = planImport(resources, factsAfter(first.writes, JOB), ctx, {
        jobId: "99999999-2222-4333-8444-555555555555",
        sourceSystem: SOURCE,
        mode: "apply",
      });
      expect(second.writes).toEqual([]);
      expect(second.report.byType.Patient.matched).toBe(expected.patients);
      const matchedItems = Object.keys(expected.byType).reduce(
        (n, t) => n + second.report.byType[t].matched,
        0,
      );
      expect(matchedItems).toBe(expected.items);
      expect(second.report.byType.Encounter.matched).toBe(expected.visits);
      expect(second.report.byType.Observation.matched).toBe(expected.observations);
    });

    test(`${folder}: a replay by the same job writes nothing and reports the same numbers`, () => {
      const first = planImport(resources, emptyFacts(), ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "apply",
      });
      const replay = planImport(resources, factsAfter(first.writes, JOB), ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "apply",
      });
      expect(replay.writes).toEqual([]);
      expect(replay.report).toEqual(first.report);
    });

    test(`${folder}: a record edited here since its import is kept and reported`, () => {
      const first = planImport(resources, emptyFacts(), ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "apply",
      });
      const edited = items(first.writes)[0];
      const second = planImport(
        resources,
        factsAfter(first.writes, JOB, new Set([edited.localId])),
        ctx,
        {
          jobId: "99999999-2222-4333-8444-555555555555",
          sourceSystem: SOURCE,
          mode: "apply",
        },
      );
      expect(second.writes).toEqual([]);
      expect(second.report.byType[edited.resourceType].changedHereKept).toBe(1);
    });

    test(`${folder}: same name and DOB as an existing patient is a possible duplicate; admin decides`, () => {
      const facts = emptyFacts();
      facts.patientsByNameDob.set(
        nameDobKey("Amira", "Haddad", "1984-03-12")!,
        ["00000000-0000-4000-8000-0000000000aa"],
      );
      facts.recordNumbers.set("00000000-0000-4000-8000-0000000000aa", 7);
      const preview = planImport(resources, facts, ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "preview",
      });
      expect(preview.report.byType.Patient).toMatchObject({
        new: expected.patients - 1,
        possibleDuplicate: 1,
      });
      expect(preview.report.possibleDuplicates).toEqual([
        {
          incomingKey: expect.any(String),
          existingPatientId: "00000000-0000-4000-8000-0000000000aa",
          // Initials and birth year only: the report is stored.
          incomingLabel: expect.stringMatching(/^Patient \d+ in the file: A\. H\., born 1984$/),
          existingLabel: "record no. 000007",
        },
      ]);
      const key = preview.report.possibleDuplicates![0].incomingKey;

      const merged = planImport(resources, facts, ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "apply",
        decisions: { [key]: "merge" },
      });
      expect(merged.writes.filter((w) => w.op === "link_patient")).toEqual([
        expect.objectContaining({
          localId: "00000000-0000-4000-8000-0000000000aa",
          externalId: key,
        }),
      ]);
      expect(
        merged.writes.filter((w) => w.op === "create_patient").length,
      ).toBe(expected.patients - 1);
      const addedToChart = merged.writes.filter(
        (w) => isRecordWrite(w) && w.patientId === "00000000-0000-4000-8000-0000000000aa",
      ).length;
      expect(addedToChart).toBeGreaterThan(0);
      expect(merged.report.merged).toEqual({ patients: 1, records: addedToChart });
      expect(merged.report.possibleDuplicates![0].incomingLabel).toBe(
        preview.report.possibleDuplicates![0].incomingLabel,
      );

      const asNew = planImport(resources, facts, ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "apply",
      });
      expect(asNew.writes.filter((w) => w.op === "create_patient").length).toBe(
        expected.patients,
      );
      expect(asNew.report.merged).toBeUndefined();

      // Applied over two steps (patients, then their records): the counts carry over.
      const ordered = [...merged.mapped].sort((a, b) => phaseOf(a) - phaseOf(b));
      const opts = { jobId: JOB, sourceSystem: SOURCE, mode: "apply" as const, decisions: { [key]: "merge" as const } };
      const first = new ImportPlanner(structuredClone(facts), opts);
      for (const m of ordered.filter((m) => phaseOf(m) < 2)) first.add(m);
      const second = new ImportPlanner(structuredClone(facts), opts).restore(first.snapshot());
      // The first step wrote the link; the next step reads it back from the database.
      second.addFacts({
        ...emptyFacts(),
        links: new Map([
          [
            linkKey("Patient", key),
            {
              localId: "00000000-0000-4000-8000-0000000000aa",
              createdByJobId: JOB,
              localExists: true,
              editedHere: false,
            },
          ],
        ]),
      });
      for (const m of ordered.filter((m) => phaseOf(m) >= 2)) second.add(m);
      expect(second.report().merged).toEqual({ patients: 1, records: addedToChart });
    });

    test(`${folder}: report strings carry no patient content`, () => {
      const { report } = planImport(resources, emptyFacts(), ctx, {
        jobId: JOB,
        sourceSystem: SOURCE,
        mode: "preview",
      });
      const text = JSON.stringify(report);
      for (const word of FIXTURE_PATIENT_WORDS)
        expect(text).not.toContain(word);
    });
  }

  test("7.0.x bare codes get their ICD-10-CM name when the code list knows it", () => {
    const facts = emptyFacts();
    facts.codeDisplays.set(
      `${ICD10_CM}|I10`,
      "Essential (primary) hypertension",
    );
    const { writes, report } = planImport(
      resourcesOf("openemr-7.0.x"),
      facts,
      ctx,
      { jobId: JOB, sourceSystem: SOURCE, mode: "apply" },
    );
    const i10 = items(writes).find((w) => w.item.code === "I10")!;
    expect(i10.item).toMatchObject({
      text: "Essential (primary) hypertension",
      codeDisplay: "Essential (primary) hypertension",
    });
    expect(
      report.notes?.some((n) => n.startsWith("Some records had only a code")),
    ).toBe(true);
  });

  test("a record Firstline sent earlier comes back as sent from Firstline, not removed here", () => {
    const resources = resourcesOf("openemr-7.0.x");
    const first = planImport(resources, emptyFacts(), ctx, {
      jobId: JOB,
      sourceSystem: SOURCE,
      mode: "apply",
    });
    const facts = factsAfter(first.writes, JOB);
    const item = items(first.writes)[0]!;
    // A send job linked it (e.g. a medicine order line): no list row of its own here.
    facts.links.set(linkKey(item.resourceType, item.externalId), {
      localId: "00000000-0000-4000-8000-0000000000bb",
      createdByJobId: "00000000-0000-4000-8000-0000000000cc",
      localExists: false,
      editedHere: false,
      sentHere: true,
    });
    const { report } = planImport(resources, facts, ctx, {
      jobId: "00000000-0000-4000-8000-0000000000dd",
      sourceSystem: SOURCE,
      mode: "preview",
    });
    const skipped = report.byType[item.resourceType]?.skipped ?? [];
    expect(skipped.find((x) => x.code === "sent_from_firstline")?.count).toBe(1);
    expect(skipped.find((x) => x.code === "removed_here")).toBeUndefined();
  });

  test("a record whose patient isn't imported is skipped with that reason", () => {
    const orphan: FhirResource = {
      resourceType: "Condition",
      id: "orphan",
      subject: { reference: "Patient/not-in-file" },
      code: { text: "Something" },
    };
    const { writes, report } = planImport([orphan], emptyFacts(), ctx, {
      jobId: JOB,
      sourceSystem: SOURCE,
      mode: "apply",
    });
    expect(writes).toEqual([]);
    expect(report.byType.Condition.skipped).toEqual([
      {
        code: "patient_not_imported",
        message: "Its patient isn't part of this import",
        count: 1,
      },
    ]);
  });

  test("1-patient Bundle with unknown code systems: codes kept, author named, practitioner listed", () => {
    const { writes, report } = planImport(
      bundleResources(),
      emptyFacts(),
      ctx,
      { jobId: JOB, sourceSystem: SOURCE, mode: "apply" },
    );
    expect(writes.filter((w) => w.op === "create_practitioner")).toEqual([
      expect.objectContaining({ sourceId: "dr-1", name: "Dr. Made Up" }),
    ]);
    const local = items(writes).find((w) => w.externalId === "c-unknown-1")!;
    expect(local.item).toMatchObject({
      codeSystem: "http://example.org/fhir/CodeSystem/local-problems",
      code: "LP-77",
    });
    expect(local.authorName).toBe("Dr. Made Up");
    expect(items(writes).length).toBe(5);
    expect(report.notTaken).toEqual({ Immunization: 1 });
    expect(report.notes).toEqual([
      "Date of birth has only year precision; left empty. (1)",
    ]);
  });

  test("a record number seen before matches the patient under a new id, within one named server", () => {
    const SERVER_SOURCE = "https://openemr.example.org";
    const facts = emptyFacts();
    facts.identifierLinks.set(
      `${identifierSystem(SERVER_SOURCE, "http://terminology.hl7.org/CodeSystem/v2-0203")}|FLT-0001`,
      {
        localId: "00000000-0000-4000-8000-0000000000bb",
        createdByJobId: "x",
        localExists: true,
        editedHere: false,
      },
    );
    const patient = resourcesOf("openemr-7.0.x").find(
      (r) => r.resourceType === "Patient",
    )!;
    const { writes, report } = planImport([patient], facts, ctx, {
      jobId: JOB,
      sourceSystem: SERVER_SOURCE,
      mode: "apply",
    });
    expect(report.byType.Patient.matched).toBe(1);
    expect(writes).toEqual([
      {
        op: "link_patient",
        localId: "00000000-0000-4000-8000-0000000000bb",
        externalId: patient.id,
        identifiers: [],
      },
    ]);
    // A file without a stated source: record numbers mean nothing across servers, so no match.
    const file = planImport([patient], facts, ctx, {
      jobId: JOB,
      sourceSystem: SOURCE,
      mode: "apply",
    });
    expect(file.report.byType.Patient.new).toBe(1);
    expect(file.writes[0]).toMatchObject({
      op: "create_patient",
      identifiers: [],
    });
  });

  test("ids of created rows are derived from the job", () => {
    const { writes } = planImport(bundleResources(), emptyFacts(), ctx, {
      jobId: JOB,
      sourceSystem: SOURCE,
      mode: "apply",
    });
    const patient = writes.find((w) => w.op === "create_patient") as Extract<
      PlannedWrite,
      { op: "create_patient" }
    >;
    expect(patient.localId).toBe(importedRowId(JOB, "Patient", "p-unknown-1"));
  });

  test("source system of a file: admin's choice, shared meta.source, single Organization, generic", () => {
    const none = new Set<string>();
    expect(chooseSourceSystem("https://oemr.example.org/", none, 5)).toBe(
      "https://oemr.example.org",
    );
    expect(
      chooseSourceSystem(null, new Set(["https://emr.example.org/"]), 0),
    ).toBe("https://emr.example.org");
    expect(
      chooseSourceSystem(null, new Set(["https://emr.example.org"]), 2),
    ).toBe(FILE_SOURCE_SYSTEM);
    expect(chooseSourceSystem(null, none, 9, new Set(["org-1"]))).toBe(
      `${FILE_SOURCE_SYSTEM}:organization:org-1`,
    );
    expect(chooseSourceSystem(null, none, 9, new Set(["org-1", "org-2"]))).toBe(
      FILE_SOURCE_SYSTEM,
    );
  });

  test("possible-duplicate labels: position, initials and birth year; record number", () => {
    expect(
      incomingPatientLabel(3, { firstName: "olena", lastName: "Kovalenko", dob: "1990-11-23" }),
    ).toBe("Patient 3 in the file: O. K., born 1990");
    expect(
      incomingPatientLabel(1, { firstName: "Émile", lastName: null, dob: null }),
    ).toBe("Patient 1 in the file: É.");
    expect(incomingPatientLabel(2, { firstName: " ", lastName: "", dob: "" })).toBe(
      "Patient 2 in the file",
    );
    expect(existingChartLabel(7)).toBe("record no. 000007");
    expect(existingChartLabel(null)).toBe("the existing chart");
  });
});
