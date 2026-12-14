// lib/fhir/send/fakeOpenEmr.ts
// An in-memory OpenEMR 8.6.0 for the send tests and the smoke script's dry run. It behaves like
// the real server where send depends on it (fhir-mapping.md → V-rows, P2-E round trip):
// - creates answer `{id, altId, lastUpdated}` and bump `meta.lastUpdated`; no versionId (V1, V7);
// - Patient needs an official name (given, family 2+), gender and birth date (V1, V9); only a
//   type-PT identifier is kept (pubpid, searchable as `identifier`); phones only with a `use`;
// - Condition needs a 2–255 title (first coding display, else code.text) and a full onset (V2);
// - AllergyIntolerance needs a 2–255 title; any onsetDateTime is refused (P2-E);
// - MedicationRequest create ignores status (stored active); update keeps it (P2-E);
// - Procedure writes answer 405 (V4); the medication and surgery lists read back over FHIR as
//   MedicationRequest / Procedure (V3, V17).
// - Encounter needs a class and a full period.start; creates answer the visit number as altId
//   (eid, V19). Vitals need an existing encounter and a LOINC code OpenEMR stores; BMI and the
//   panel are refused; vitals of one encounter and time share one form (and its lastUpdated); a
//   second POST of a code already on the form is refused naming the stored Observation; a PUT
//   can't change the time and ignores `status` (V20–V24). A MedicationRequest's encounter must
//   exist (V25). Documents keep the `eid` they were uploaded with (V23).
// - Prescriptions through its own API (V29): `dosage` is a column FHIR never writes; a row made
//   there has no change time, so its FHIR lastUpdated is the time of each read until one write.
// Faults can be injected per operation, and `afterCreate` can throw to simulate a crash after
// the server answered. Never used by the app.

import { randomUUID } from "node:crypto";
import { RemoteError, type CreateResult, type OpenEmrApi, type PrescriptionEntry, type UpdateResult } from "../remote/types";
import type { Bundle, FhirResource, Patient } from "../types";
import type { CodeableConcept } from "../mappers/fhirTypes";
import type { SendFhirClient } from "./types";
import { conceptTitle } from "./plan";

export type FakeOp =
  | "create"
  | "update"
  | "read"
  | "search"
  | "searchByPatient"
  | "patientNumericId"
  | "createMedication"
  | "updateMedication"
  | "createSurgery"
  | "updateSurgery"
  | "uploadDocument"
  | "listDocuments"
  | "encounterNumber"
  | "createPrescription"
  | "readPrescription"
  | "stopPrescription";

export interface FakeRecord {
  resourceType: string;
  id: string;
  /** OpenEMR's own row id (pid for patients). */
  altId: string;
  resource: FhirResource & { id: string };
  patientUuid: string | null;
  lastUpdated: string;
}

interface Fault {
  op: FakeOp;
  error: () => RemoteError;
  times: number;
  /** Throw after doing the work (the answer is lost on the way back). */
  afterWork?: boolean;
}

const v = (fields: string[], message: string) =>
  new RemoteError("validation", message, { status: 400, fields, serverMessage: `made-up server text for ${fields.join(",")}` });

function titleOf(r: { code?: CodeableConcept; medicationCodeableConcept?: CodeableConcept }): string {
  return conceptTitle(r.code ?? r.medicationCodeableConcept);
}

function patientRef(r: Record<string, unknown>): string | null {
  for (const key of ["subject", "patient"]) {
    const ref = (r[key] as { reference?: string } | undefined)?.reference;
    if (ref?.startsWith("Patient/")) return ref.slice("Patient/".length);
  }
  return null;
}

/** The vitals codes OpenEMR stores (E2). */
const FAKE_VITAL_CODES = new Set(["8310-5", "8867-4", "9279-1", "8302-2", "29463-7", "59408-5", "2708-6", "85354-9", "9843-4"]);

function vitalCode(r: FhirResource): string | undefined {
  return ((r as { code?: CodeableConcept }).code?.coding ?? []).find((c) => c.system === "http://loinc.org")?.code;
}
function vitalForm(r: FhirResource): string {
  const x = r as { encounter?: { reference?: string }; effectiveDateTime?: string };
  return `${x.encounter?.reference ?? ""}|${Date.parse(x.effectiveDateTime ?? "")}`;
}

export class FakeOpenEmr implements SendFhirClient, OpenEmrApi {
  readonly records = new Map<string, FakeRecord>();
  readonly calls: Array<{ op: FakeOp; resourceType?: string }> = [];
  readonly documents = new Map<string, Array<{ id: string; filename: string; docdate: string | null }>>();
  /** The visit number each uploaded document was tied to (V23), by document id. */
  readonly documentEid = new Map<string, string | null>();
  /** Uploaded file text by document id. */
  readonly documentText = new Map<string, string>();
  /** The `dosage` column of prescriptions made through the own API (the card's Details), by uuid. */
  readonly rxDosage = new Map<string, string | null>();
  /** Visit number each own-API prescription was filed under, by uuid. */
  readonly rxEncounter = new Map<string, string | null>();
  /** Own-API prescriptions not written since: their lastUpdated moves on every read (V29). */
  private readonly rxUnwritten = new Set<string>();
  /** Titles refused with a validation error (mixed success and refusal). */
  readonly refuseTitles = new Set<string>();
  /** Called after a create is stored, before it answers; throw to simulate a crash. */
  afterCreate: ((result: CreateResult, resource: FhirResource) => void) | null = null;
  /** False: creates answer without lastUpdated (the caller must re-read). */
  returnLastUpdated = true;
  search?: SendFhirClient["search"];

  private faults: Fault[] = [];
  private tick = 0;
  private nextPid = 1;
  private nextRow = 1;
  private readonly base: number;
  private readonly clock: (() => Date) | null;
  private last = 0;

  /** `clock`: the server's time for lastUpdated (each write at least a second after the last). */
  constructor(opts: { search?: boolean; start?: Date; clock?: () => Date } = {}) {
    this.base = (opts.start ?? new Date("2026-12-13T10:00:00.000Z")).getTime();
    this.clock = opts.clock ?? null;
    if (opts.search !== false) this.search = (rt, params) => this.doSearch(rt, params);
  }

  // ── Test controls ──

  fail(op: FakeOp, error: () => RemoteError, times = 1, opts: { afterWork?: boolean } = {}): void {
    this.faults.push({ op, error, times, afterWork: opts.afterWork });
  }

  /** Someone edits the record in OpenEMR. */
  editThere(resourceType: string, id: string): void {
    const rec = this.get(resourceType, id);
    if (!rec) throw new Error("no such record");
    this.bump(rec);
  }

  all(resourceType: string): FakeRecord[] {
    return [...this.records.values()].filter((r) => r.resourceType === resourceType);
  }

  count(op: FakeOp, resourceType?: string): number {
    return this.calls.filter((c) => c.op === op && (!resourceType || c.resourceType === resourceType)).length;
  }

  get(resourceType: string, id: string): FakeRecord | undefined {
    return this.records.get(`${resourceType}/${id}`);
  }

  // ── Internals ──

  private nextTime(): string {
    this.tick++;
    const t = this.clock ? Math.max(this.clock().getTime(), this.last + 1000) : this.base + this.tick * 1000;
    this.last = t;
    return new Date(t).toISOString();
  }

  private bump(rec: FakeRecord): void {
    rec.lastUpdated = this.nextTime();
    rec.resource.meta = { ...(rec.resource.meta ?? {}), lastUpdated: rec.lastUpdated, versionId: "1" };
  }

  private enter(op: FakeOp, resourceType?: string): Fault | null {
    this.calls.push({ op, resourceType });
    const i = this.faults.findIndex((f) => f.op === op && f.times > 0);
    if (i < 0) return null;
    const fault = this.faults[i];
    fault.times--;
    if (!fault.afterWork) throw fault.error();
    return fault;
  }

  private patientByPid(pid: string): FakeRecord {
    const rec = this.all("Patient").find((r) => r.altId === pid);
    if (!rec) throw new RemoteError("not_found", "Patient not found", { status: 404 });
    return rec;
  }

  private validate(resource: FhirResource, creating: boolean): void {
    const r = resource as unknown as Record<string, unknown>;
    switch (resource.resourceType) {
      case "Patient": {
        const p = resource as Patient;
        const name = p.name?.find((n) => n.use === "official");
        if (!name?.given?.[0]) throw v(["fname"], "Patient: first name missing");
        if (!name.family || [...name.family].length < 2) throw v(["lname"], "Patient: last name too short");
        if (!p.gender || p.gender === "unknown") throw v(["sex"], "Patient: gender missing");
        if (!p.birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate)) throw v(["DOB"], "Patient: birth date missing");
        return;
      }
      case "Condition":
      case "AllergyIntolerance": {
        const t = titleOf(r as never);
        if ([...t].length < 2 || [...t].length > 255) throw v(["title"], `${resource.resourceType}: title length`);
        if (this.refuseTitles.has(t)) throw v(["title"], `${resource.resourceType}: refused`);
        if (resource.resourceType === "Condition" && creating) {
          const onset = r.onsetDateTime as string | undefined;
          if (!onset) throw v(["begdate"], "Condition: begdate must be provided");
          if (!/^\d{4}-\d{2}-\d{2}/.test(onset)) {
            throw new RemoteError("validation", "Condition: invalid resource", { status: 400 });
          }
        }
        if (resource.resourceType === "AllergyIntolerance" && r.onsetDateTime !== undefined) {
          throw v(["begdate"], "AllergyIntolerance: begdate must be a valid date");
        }
        break;
      }
      case "MedicationRequest": {
        const t = titleOf(r as never);
        if (!t) throw v(["drug"], "MedicationRequest: drug missing");
        if (this.refuseTitles.has(t)) throw v(["drug"], "MedicationRequest: refused");
        const enc = (r.encounter as { reference?: string } | undefined)?.reference?.replace(/^Encounter\//, "");
        if (enc && !this.get("Encounter", enc)) throw v(["encounter"], "MedicationRequest: encounter could not be resolved");
        break;
      }
      case "Encounter": {
        const cls = (r.class as { code?: string } | undefined)?.code;
        if (!cls || !["AMB", "VR", "HH", "FLD", "EMER", "IMP"].includes(cls)) throw v(["class_code"], "Encounter: class");
        const start = (r.period as { start?: string } | undefined)?.start;
        if (!start || !/^\d{4}-\d{2}-\d{2}T/.test(start)) throw v(["date"], "Encounter: period.start");
        break;
      }
      case "Observation": {
        const code = ((r.code as CodeableConcept | undefined)?.coding ?? []).find((c) => c.system === "http://loinc.org")?.code;
        if (code === "39156-5" || code === "85353-1") throw v(["code"], `Observation: ${code} cannot be written`);
        if (!code || !FAKE_VITAL_CODES.has(code)) throw v(["code"], "Observation: not a vital sign OpenEMR can store");
        const enc = (r.encounter as { reference?: string } | undefined)?.reference?.replace(/^Encounter\//, "");
        if (!enc || !this.get("Encounter", enc)) throw v(["encounter"], "Observation: encounter required");
        if (!r.effectiveDateTime) throw v(["effectiveDateTime"], "Observation: effectiveDateTime required");
        const value = (r.valueQuantity as { value?: number } | undefined)?.value;
        const parts = (r.component as Array<{ valueQuantity?: { value?: number } }> | undefined) ?? [];
        if (value === undefined && !parts.length) throw v(["value"], "Observation: no value");
        if ((value !== undefined && value <= 0) || parts.some((p) => (p.valueQuantity?.value ?? 1) <= 0)) {
          throw v(["valueQuantity"], "Observation: must be greater than zero");
        }
        break;
      }
      case "Procedure":
        throw new RemoteError("version", "Procedure writes are not supported", { status: 405 });
      default:
        throw new RemoteError("version", `${resource.resourceType} writes are not supported`, { status: 405 });
    }
    const ref = patientRef(r);
    if (!ref || !this.get("Patient", ref)) throw v(["puuid"], `${resource.resourceType}: patient unknown`);
  }

  /** What OpenEMR keeps of a written resource. */
  private stored(resource: FhirResource, creating: boolean): FhirResource {
    const copy = structuredClone(resource) as FhirResource & Record<string, unknown>;
    if (copy.resourceType === "Patient") {
      const p = copy as Patient;
      p.identifier = p.identifier?.filter((i) => i.type?.coding?.some((c) => c.code === "PT"));
      p.telecom = p.telecom?.filter((t) => t.system !== "phone" || !!t.use);
      delete p.communication;
    }
    if (copy.resourceType === "Condition" || copy.resourceType === "AllergyIntolerance") {
      // Reads carry the title as code.text only (V18).
      (copy as { code?: CodeableConcept }).code = { text: titleOf(copy as never) };
    }
    if (copy.resourceType === "MedicationRequest" && creating) {
      (copy as { status?: string }).status = "active";
    }
    return copy;
  }

  // ── FhirClient ──

  async capabilities(): Promise<never> {
    throw new Error("not used by send");
  }
  async startExport(): Promise<never> {
    throw new Error("not used by send");
  }
  async pollExport(): Promise<never> {
    throw new Error("not used by send");
  }
  async downloadExportFile(): Promise<never> {
    throw new Error("not used by send");
  }

  async searchByPatient(resourceType: string, patientId: string): Promise<Bundle> {
    this.enter("searchByPatient", resourceType);
    const entry = this.all(resourceType)
      .filter((r) => r.patientUuid === patientId)
      .map((r) => ({ resource: structuredClone(r.resource) }));
    return { resourceType: "Bundle", type: "searchset", entry } as Bundle;
  }

  private async doSearch(resourceType: string, params: Record<string, string>): Promise<Bundle> {
    this.enter("search", resourceType);
    const lower = (s: string | undefined) => (s ?? "").toLowerCase();
    const entry = this.all(resourceType)
      .filter((r) => {
        if (resourceType !== "Patient") return false;
        const p = r.resource as Patient;
        if (params.identifier && !(p.identifier ?? []).some((i) => i.value === params.identifier)) return false;
        const name = p.name?.find((n) => n.use === "official");
        if (params.family && !lower(name?.family).startsWith(lower(params.family))) return false;
        if (params.given && !lower(name?.given?.[0]).startsWith(lower(params.given))) return false;
        if (params.birthdate && p.birthDate !== params.birthdate) return false;
        return true;
      })
      .map((r) => ({ resource: structuredClone(r.resource) }));
    return { resourceType: "Bundle", type: "searchset", entry } as Bundle;
  }

  async read<T extends FhirResource = FhirResource>(resourceType: string, id: string): Promise<T> {
    this.enter("read", resourceType);
    const rec = this.get(resourceType, id);
    if (!rec) throw new RemoteError("not_found", `${resourceType} not found`, { status: 404 });
    if (this.rxUnwritten.has(id)) this.bump(rec);
    return structuredClone(rec.resource) as unknown as T;
  }

  /** Vitals sharing one vitals form (same encounter and time): one lastUpdated (V21). */
  private formSiblings(resource: FhirResource): FakeRecord[] {
    if (resource.resourceType !== "Observation") return [];
    const form = vitalForm(resource);
    return this.all("Observation").filter((o) => vitalForm(o.resource) === form);
  }

  async create(resource: FhirResource): Promise<CreateResult> {
    const fault = this.enter("create", resource.resourceType);
    this.validate(resource, true);
    if (resource.resourceType === "Observation") {
      const code = vitalCode(resource);
      const there = this.formSiblings(resource).find((o) => vitalCode(o.resource) === code);
      if (there) {
        throw new RemoteError("validation", "Observation create refused (400): fields code", {
          status: 400,
          fields: ["code"],
          serverMessage: `A "${code}" reading already exists for this encounter at this effectiveDateTime (Observation/${there.id})`,
        });
      }
    }
    const id = randomUUID();
    const altId = resource.resourceType === "Patient" ? String(this.nextPid++) : String(this.nextRow++);
    const rec: FakeRecord = {
      resourceType: resource.resourceType,
      id,
      altId,
      resource: { ...(this.stored(resource, true) as FhirResource), id } as FhirResource & { id: string },
      patientUuid: resource.resourceType === "Patient" ? id : patientRef(resource as never),
      lastUpdated: "",
    };
    this.bump(rec);
    for (const sib of this.formSiblings(resource)) {
      sib.lastUpdated = rec.lastUpdated;
      sib.resource.meta = { ...(sib.resource.meta ?? {}), lastUpdated: rec.lastUpdated, versionId: "1" };
    }
    this.records.set(`${rec.resourceType}/${id}`, rec);
    const result: CreateResult = { id, altId, lastUpdated: this.returnLastUpdated ? rec.lastUpdated : null };
    if (fault) throw fault.error();
    this.afterCreate?.(result, resource);
    return result;
  }

  async update(resource: FhirResource & { id: string }): Promise<UpdateResult> {
    this.enter("update", resource.resourceType);
    const rec = this.get(resource.resourceType, resource.id);
    if (!rec) throw new RemoteError("not_found", `${resource.resourceType} not found`, { status: 404 });
    this.validate(resource, false);
    if (resource.resourceType === "Observation") {
      if (vitalForm(resource) !== vitalForm(rec.resource)) {
        throw v(["effectiveDateTime"], "Observation: effectiveDateTime is shared by every vital sign on this record");
      }
      // `status` is not stored (V24).
      (resource as { status?: string }).status = (rec.resource as { status?: string }).status;
    }
    rec.resource = { ...(this.stored(resource, false) as FhirResource), id: rec.id } as FhirResource & { id: string };
    this.rxUnwritten.delete(rec.id);
    this.bump(rec);
    for (const sib of this.formSiblings(rec.resource)) {
      sib.lastUpdated = rec.lastUpdated;
      sib.resource.meta = { ...(sib.resource.meta ?? {}), lastUpdated: rec.lastUpdated, versionId: "1" };
    }
    return { id: rec.id, lastUpdated: this.returnLastUpdated ? rec.lastUpdated : null };
  }

  // ── OpenEmrApi ──

  async patientNumericId(patientUuid: string): Promise<string> {
    this.enter("patientNumericId", "Patient");
    const rec = this.get("Patient", patientUuid);
    if (!rec) throw new RemoteError("not_found", "Patient not found", { status: 404 });
    return rec.altId;
  }

  private listEntry(
    op: FakeOp,
    resourceType: "MedicationRequest" | "Procedure",
    pid: string,
    entry: { title: string; begdate?: string | null; enddate?: string | null; comments?: string | null },
  ): CreateResult {
    const fault = this.enter(op, resourceType);
    const patient = this.patientByPid(pid);
    const len = [...(entry.title ?? "")].length;
    if (len < 2 || len > 255) throw v(["title"], `${op}: title length`);
    if (this.refuseTitles.has(entry.title)) throw v(["title"], `${op}: refused`);
    if (entry.begdate && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(entry.begdate)) {
      throw v(["begdate"], `${op}: begdate format`);
    }
    const id = randomUUID();
    const altId = String(this.nextRow++);
    const resource =
      resourceType === "MedicationRequest"
        ? { resourceType, id, status: entry.enddate ? "completed" : "active", intent: "plan", medicationCodeableConcept: { text: entry.title }, subject: { reference: `Patient/${patient.id}` } }
        : { resourceType, id, status: "completed", code: { text: entry.title }, subject: { reference: `Patient/${patient.id}` } };
    const rec: FakeRecord = {
      resourceType,
      id,
      altId,
      resource: resource as unknown as FhirResource & { id: string },
      patientUuid: patient.id,
      lastUpdated: "",
    };
    this.bump(rec);
    this.records.set(`${resourceType}/${id}`, rec);
    const result = { id, altId, lastUpdated: null };
    if (fault) throw fault.error();
    return result;
  }

  private updateListEntry(
    op: FakeOp,
    resourceType: "MedicationRequest" | "Procedure",
    pid: string,
    id: string,
    entry: { title: string; enddate?: string | null },
  ): UpdateResult {
    this.enter(op, resourceType);
    this.patientByPid(pid);
    const rec = this.get(resourceType, id) ?? this.all(resourceType).find((r) => r.altId === id);
    if (!rec) throw new RemoteError("not_found", `${op}: not found`, { status: 404 });
    const r = rec.resource as unknown as Record<string, unknown>;
    if (resourceType === "MedicationRequest") {
      r.medicationCodeableConcept = { text: entry.title };
      r.status = entry.enddate ? "completed" : "active";
    } else r.code = { text: entry.title };
    this.bump(rec);
    return { id: rec.id, lastUpdated: null };
  }

  async createMedication(pid: string, entry: { title: string; begdate?: string | null; enddate?: string | null; comments?: string | null }) {
    return this.listEntry("createMedication", "MedicationRequest", pid, entry);
  }
  async updateMedication(pid: string, id: string, entry: { title: string; enddate?: string | null }) {
    return this.updateListEntry("updateMedication", "MedicationRequest", pid, id, entry);
  }
  async createSurgery(pid: string, entry: { title: string; begdate?: string | null; comments?: string | null }) {
    return this.listEntry("createSurgery", "Procedure", pid, entry);
  }
  async updateSurgery(pid: string, id: string, entry: { title: string; enddate?: string | null }) {
    return this.updateListEntry("updateSurgery", "Procedure", pid, id, entry);
  }

  async encounterNumber(patientUuid: string, encounterUuid: string): Promise<string | null> {
    this.enter("encounterNumber", "Encounter");
    const rec = this.get("Encounter", encounterUuid);
    return rec && rec.patientUuid === patientUuid ? rec.altId : null;
  }

  async createPrescription(pid: string, entry: PrescriptionEntry): Promise<CreateResult> {
    const fault = this.enter("createPrescription", "MedicationRequest");
    const patient = this.patientByPid(pid);
    if (!entry.drug) throw v(["drug"], "createPrescription: drug missing");
    if ([...entry.drug].length > 150) throw v(["drug"], "createPrescription: drug too long");
    if (entry.dosage && [...entry.dosage].length > 100) throw v(["dosage"], "createPrescription: dosage too long");
    if (this.refuseTitles.has(entry.drug)) throw v(["drug"], "createPrescription: refused");
    let encounter: FakeRecord | undefined;
    if (entry.encounter) {
      encounter = this.all("Encounter").find((e) => e.altId === entry.encounter);
      if (!encounter || encounter.patientUuid !== patient.id) throw v(["encounter"], "Encounter reference does not belong to this patient");
    }
    const id = randomUUID();
    const altId = String(this.nextRow++);
    const resource = {
      resourceType: "MedicationRequest",
      id,
      status: "active",
      intent: "order",
      medicationCodeableConcept: { text: entry.drug },
      subject: { reference: `Patient/${patient.id}` },
      ...(entry.instructions ? { dosageInstruction: [{ text: entry.instructions }] } : {}),
      ...(encounter ? { encounter: { reference: `Encounter/${encounter.id}` } } : {}),
    };
    const rec: FakeRecord = {
      resourceType: "MedicationRequest",
      id,
      altId,
      resource: resource as unknown as FhirResource & { id: string },
      patientUuid: patient.id,
      lastUpdated: "",
    };
    this.bump(rec);
    this.records.set(`MedicationRequest/${id}`, rec);
    this.rxDosage.set(id, entry.dosage ?? null);
    this.rxEncounter.set(id, entry.encounter ?? null);
    this.rxUnwritten.add(id);
    const result = { id, altId, lastUpdated: null };
    if (fault) throw fault.error();
    this.afterCreate?.(result, resource as unknown as FhirResource);
    return result;
  }

  async readPrescription(uuid: string): Promise<{ uuid: string; dosage: string | null; active: boolean } | null> {
    this.enter("readPrescription", "MedicationRequest");
    const rec = this.get("MedicationRequest", uuid);
    if (!rec) return null;
    const status = (rec.resource as { status?: string }).status;
    return { uuid, dosage: this.rxDosage.get(uuid) ?? null, active: status !== "stopped" && status !== "cancelled" };
  }

  async stopPrescription(uuid: string, patientUuid: string): Promise<void> {
    this.enter("stopPrescription", "MedicationRequest");
    const rec = this.get("MedicationRequest", uuid);
    if (!rec) throw new RemoteError("not_found", "Prescription stop: not found in OpenEMR", { status: 400 });
    if (rec.patientUuid !== patientUuid) throw v(["patient.uuid"], "Prescription does not belong to the specified patient.");
    (rec.resource as { status?: string }).status = "stopped";
    this.rxUnwritten.delete(uuid);
    this.bump(rec);
  }

  async uploadDocument(
    pid: string,
    category: string,
    fileName: string,
    body?: Uint8Array,
    _mimeType?: string,
    opts?: { eid?: string | null },
  ): Promise<void> {
    const fault = this.enter("uploadDocument");
    this.patientByPid(pid);
    const key = `${pid}|${category}`;
    const list = this.documents.get(key) ?? [];
    const id = String(this.nextRow++);
    list.push({ id, filename: fileName, docdate: null });
    this.documents.set(key, list);
    this.documentEid.set(id, opts?.eid ?? null);
    if (body) this.documentText.set(id, new TextDecoder().decode(body));
    if (fault) throw fault.error();
  }

  async listDocuments(pid: string, category: string) {
    this.enter("listDocuments");
    return [...(this.documents.get(`${pid}|${category}`) ?? [])];
  }
}
