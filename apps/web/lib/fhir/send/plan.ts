// lib/fhir/send/plan.ts
// One patient + their rows + what was sent before → the ordered list of things to do on the
// OpenEMR side (README → Flows → Send; fhir-mapping.md → What OpenEMR accepts on write). Pure:
// no database, no network, the clock comes from the context.
//
// Order: Patient → Conditions (patient-row diagnosis, then problems) → AllergyIntolerances →
// reported medicines (OpenEMR's own medication list, O7/V3/Q19) → medicine-order lines
// (MedicationRequest orders) → surgeries (P3-G's SendSurgery; Procedure has no FHIR write, V4) →
// notes (P3-G's SendNotes) → the Firstline summary document (family and social history, Q17;
// summary.ts) → kinds that are never sent, with the reason from support.ts.
//
// OpenEMR rules applied here:
// - titles over 255 characters are cut, with the full text in the note (O4);
// - a problem without a start date gets the date it was recorded, with a note (Kyle, O4, V2);
// - the Patient name carries `use: official` (V1; patientToFhir already sets it);
// - titles under 2 characters are not sent (O4) and say so;
// - entered-in-error rows go only when they were sent before (D10), as that status;
// - only records Firstline created there are updated (D10); records that came from OpenEMR are
//   left alone, and rows not changed since their last send are not sent again.

import type { FhirResource } from "../types";
import type {
  AllergyIntolerance,
  Annotation,
  CodeableConcept,
  Condition,
  MedicationRequest,
  Patient,
} from "../mappers/fhirTypes";
import type { MapperContext, SendItemReport } from "../jobs/types";
import type { ListItemRowInput } from "../mappers/common";
import type { MedOrderInput } from "../mappers/medOrder";
import type { NoteRowInput } from "../mappers/note";
import type { PatientConditionsInput } from "../mappers/patientConditions";
import type { SocialHistoryInput } from "../mappers/socialHistory";
import * as problem from "../mappers/problem";
import * as allergy from "../mappers/allergy";
import * as medOrder from "../mappers/medOrder";
import * as patientConditions from "../mappers/patientConditions";
import { patientToFhir, type PatientRowInput } from "../patient";
import { PATIENT_FIELD, patientFieldId } from "../ids";
import { IDENTIFIER_TYPE } from "../systems";
import { parseTimestamp, toFhirDate } from "../dates";
import { clean, codePointLength, cutText } from "../text";
import { getSupport } from "../support";
import type { Timestamp } from "../types";
import { MAX_TITLE, patientReadiness, titleLongEnough, type ReadinessInput } from "./readiness";
import { buildFirstlineSummary, decideSummary, summaryLocalId, type FirstlineSummary } from "./summary";
import { SEND_RESOURCE_TYPE, type ExternalLink } from "./types";

// ── Input ──

export interface SendPatientRow
  extends PatientRowInput,
    PatientConditionsInput,
    SocialHistoryInput,
    ReadinessInput {
  id: string;
  createdAt?: Timestamp | null;
}

export interface SendPatientData {
  patient: SendPatientRow;
  listItems: ListItemRowInput[];
  medOrders: MedOrderInput[];
  /** Drafts may be passed; they never go. */
  notes: NoteRowInput[];
  /** `rx_orders` ids: prescriptions are sent from Phase 4, listed as not sent until then. */
  prescriptionIds: string[];
  /** Current care-team members (listed as not sent when there are any). */
  careTeamCount: number;
}

// ── Output ──

export type SendKind =
  | "patient"
  | "diagnosis"
  | "problem"
  | "allergy"
  | "medication"
  | "med_order"
  | "surgery"
  | "note"
  | "summary";

/** What to do with a record that goes over a write. */
export type WriteAction =
  /** No link: create, then store the id. */
  | "create"
  /** Firstline created it there and it changed here since: check the version, then update. */
  | "update"
  /** A pending link from an interrupted create: look for it on the server first. */
  | "recover";

interface WriteBase {
  kind: SendKind;
  localId: string;
  resourceType: string;
  action: WriteAction;
  link: ExternalLink | null;
  /** The title OpenEMR will store (for finding the record after an interrupted create). */
  title: string;
}

export interface FhirWrite extends WriteBase {
  via: "fhir";
  /** No `id`, no `meta`; references to the patient say `Patient/<Firstline id>` until sent. */
  resource: FhirResource;
  /**
   * OpenEMR stores a created MedicationRequest as active whatever its status: after the create,
   * update it with this status and re-read the version.
   */
  statusAfterCreate?: string;
}

/** OpenEMR's medication list entry (OpenEmrApi.createMedication / updateMedication). */
export interface MedicationEntry {
  title: string;
  begdate: string | null;
  enddate: string | null;
  comments: string | null;
}

export interface MedicationWrite extends WriteBase {
  via: "openemr-medication";
  entry: MedicationEntry;
}

export interface SurgeryStep {
  via: "surgery";
  kind: "surgery";
  localId: string;
  item: ListItemRowInput;
  /** Owned link (possibly pending) or null for a first send. */
  link: ExternalLink | null;
}

export interface NotesStep {
  via: "notes";
  notes: NoteRowInput[];
}

/** The Firstline summary document (summary.ts): a new dated copy when its content changed. */
export interface SummaryStep {
  via: "summary";
  kind: "summary";
  localId: string;
  summary: FirstlineSummary;
  /** Owned link (possibly pending) or null for a first send. */
  link: ExternalLink | null;
}

/** Decided without a request: unchanged, came from OpenEMR, not sent by design, … */
export interface ReportStep {
  via: "report";
  item: SendItemReport;
}

export type PlanStep = FhirWrite | MedicationWrite | SurgeryStep | NotesStep | SummaryStep | ReportStep;

export interface SendPlan {
  ready: boolean;
  reasons: string[];
  steps: PlanStep[];
  /** Content-free notes for the job report ("2 problems had no start date; …"). */
  notes: string[];
  /** The counts behind `notes`, for totals over a whole job. */
  fills: PlanFills;
}

export interface PlanFills {
  /** Problems sent with the recorded date as start date. */
  noStartDate: number;
  /** Titles cut to 255 characters. */
  cutTitles: number;
}

/** Content-free report notes for fill-in totals. */
export function fillNotes(f: PlanFills): string[] {
  const notes: string[] = [];
  if (f.noStartDate) {
    notes.push(
      `${f.noStartDate} problem${f.noStartDate === 1 ? "" : "s"} had no start date; the date recorded was sent, with a note.`,
    );
  }
  if (f.cutTitles) {
    notes.push(
      `${f.cutTitles} name${f.cutTitles === 1 ? " was" : "s were"} longer than ${MAX_TITLE} characters; cut, with the full text in the note.`,
    );
  }
  return notes;
}

// ── Reasons (plain words, never patient content) ──

export const PLAN_REASONS = {
  fromOpenEmr: "Came from OpenEMR; Firstline only changes records it created there",
  removedBeforeSent: "Removed in Firstline before it was ever sent",
  shortTitle: "Name is shorter than 2 characters; OpenEMR needs at least 2. Edit it in the chart",
  diagnosisCleared: "Diagnosis was cleared in Firstline; left as it is in OpenEMR",
  chiefComplaint:
    "Not sent: OpenEMR stores a health-concern Condition as a medical problem",
  laterPhase: "Not sent yet; planned for a later version",
} as const;

/** Notes added to what is sent (they reach OpenEMR's comments; no patient content of ours). */
export const START_DATE_NOTE = "Start date unknown; date recorded in Firstline used.";
export const FULL_NAME_PREFIX = "Full name: ";
export const REMOVED_NOTE = "Removed in Firstline (entered in error).";

/** The first sentence of a support.ts reason (the rest explains other directions). */
export function supportReason(key: string): string {
  const row = getSupport(key);
  if (row.reason) {
    const first = row.reason.split(/(?<=\.)\s+/)[0];
    return first.trim();
  }
  if (row.sendToOpenEmr.status === "later") return PLAN_REASONS.laterPhase;
  return "Not sent";
}

// ── Helpers ──

function changedAt(...values: Array<Timestamp | null | undefined>): Date | null {
  let best: Date | null = null;
  for (const v of values) {
    const d = parseTimestamp(v ?? null);
    if (d && (!best || d > best)) best = d;
  }
  return best;
}

function byCreated<T extends { id: string; createdAt?: Timestamp | null }>(a: T, b: T): number {
  const ta = parseTimestamp(a.createdAt ?? null)?.getTime() ?? 0;
  const tb = parseTimestamp(b.createdAt ?? null)?.getTime() ?? 0;
  return ta - tb || a.id.localeCompare(b.id);
}

/** Drop what the receiving server assigns: the id (set again on update) and our meta. */
function strip<T extends FhirResource>(resource: T): T {
  const copy = structuredClone(resource) as T & { id?: string; meta?: unknown };
  delete copy.id;
  delete copy.meta;
  return copy;
}

function addNote(resource: { note?: Annotation[] }, text: string): void {
  resource.note = [...(resource.note ?? []), { text }];
}

/** OpenEMR's title for a Condition / AllergyIntolerance: first coding display, else code.text. */
export function conceptTitle(concept: CodeableConcept | undefined): string {
  for (const c of concept?.coding ?? []) {
    const d = clean(c.display);
    if (d) return d;
  }
  return clean(concept?.text) ?? "";
}

/** Cut every display and the text to 255; returns the full title when the title itself was cut. */
function fitConcept(concept: CodeableConcept): string | null {
  const title = conceptTitle(concept);
  const cutTitle = codePointLength(title) > MAX_TITLE;
  for (const c of concept.coding ?? []) {
    if (c.display && codePointLength(c.display) > MAX_TITLE) c.display = cutText(c.display, MAX_TITLE).head;
  }
  if (concept.text && codePointLength(concept.text) > MAX_TITLE) {
    concept.text = cutText(concept.text, MAX_TITLE).head;
  }
  return cutTitle ? title : null;
}

/** A title cut to 255 with what didn't fit, for list entries sent through OpenEMR's own API. */
export function fitTitle(text: string): { title: string; full: string | null } {
  const t = clean(text) ?? "";
  if (codePointLength(t) <= MAX_TITLE) return { title: t, full: null };
  return { title: cutText(t, MAX_TITLE).head, full: t };
}

/** `YYYY-MM-DD` → OpenEMR's list date format (`Y-m-d H:i:s`, V17). */
export function listDate(day: string | null | undefined): string | null {
  const d = clean(day);
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d} 00:00:00` : null;
}

type Decision =
  | { action: WriteAction; link: ExternalLink | null }
  | { report: Omit<SendItemReport, "kind" | "localId"> };

/**
 * Create, update, recover, or nothing to do. `links` are every link of this local row on the
 * connected server, whatever their resource type.
 */
export function decide(
  links: ExternalLink[],
  opts: { changedAt: Date | null; enteredInError?: boolean },
): Decision {
  if (links.some((l) => !l.owned)) {
    return { report: { outcome: "unchanged", reason: PLAN_REASONS.fromOpenEmr } };
  }
  const link = links[0] ?? null;
  if (!link) {
    if (opts.enteredInError) return { report: { outcome: "not_sent", reason: PLAN_REASONS.removedBeforeSent } };
    return { action: "create", link: null };
  }
  if (link.pending) return { action: "recover", link };
  if (link.lastSyncedAt && opts.changedAt && opts.changedAt.getTime() <= link.lastSyncedAt.getTime()) {
    return { report: { outcome: "unchanged" } };
  }
  return { action: "update", link };
}

// ── Builders ──

function problemWrite(
  row: ListItemRowInput,
  ctx: MapperContext,
  counters: Counters,
): { resource: Condition; title: string } | null {
  const c = strip(problem.toFhir(row, ctx));
  return fitCondition(c, row.createdAt ?? null, ctx, counters);
}

function fitCondition(
  c: Condition,
  recordedAt: Timestamp | null,
  ctx: MapperContext,
  counters: Counters,
): { resource: Condition; title: string } | null {
  c.code = c.code ?? {};
  const full = fitConcept(c.code);
  const title = conceptTitle(c.code);
  if (!titleLongEnough(title)) return null;
  if (full) {
    addNote(c, `${FULL_NAME_PREFIX}${full}`);
    counters.cut++;
  }
  if (!c.onsetDateTime) {
    c.onsetDateTime = toFhirDate(recordedAt ?? null) ?? toFhirDate(ctx.now());
    addNote(c, START_DATE_NOTE);
    counters.noStart++;
  }
  return { resource: c, title };
}

/** HL7 v2-0203 `PT`: the only identifier type OpenEMR keeps on a Patient (as its pubpid). */
export const IDENTIFIER_TYPE_PT = {
  system: IDENTIFIER_TYPE,
  code: "PT",
  display: "Patient external identifier",
} as const;

/** The Patient as OpenEMR keeps it: record number as type PT, phones with a `use`. */
export function adaptPatient(p: Patient): Patient {
  const out = structuredClone(p);
  out.identifier = (out.identifier ?? []).map((id) => ({ ...id, type: { coding: [{ ...IDENTIFIER_TYPE_PT }] } }));
  if (!out.identifier.length) delete out.identifier;
  out.telecom = out.telecom?.map((t) => (t.system === "phone" && !t.use ? { ...t, use: "mobile" as const } : t));
  if (!out.telecom) delete out.telecom;
  return out;
}

/** The AllergyIntolerance as OpenEMR takes it: no onset; start, reaction and severity in the note. */
export function adaptAllergy(a: AllergyIntolerance, row: Pick<ListItemRowInput, "reaction" | "severity">): AllergyIntolerance {
  const out = structuredClone(a);
  const extra: string[] = [];
  if (out.onsetDateTime) extra.push(`Started: ${out.onsetDateTime}`);
  delete out.onsetDateTime;
  const reaction = clean(row.reaction);
  if (reaction) {
    extra.push(`Reaction: ${reaction}`);
    // The mapper's note already says the severity when it couldn't go with the reaction.
    const severity = clean(row.severity);
    const inNote = (out.note ?? []).some((n) => n.text.includes("Severity:"));
    if (severity && !inNote) extra.push(`Severity: ${severity}`);
  }
  if (extra.length) addNote(out, extra.join(". "));
  return out;
}

/** A non-active MedicationRequest needs an update after the create (OpenEMR stores it active). */
export function adaptMedicationRequest(r: MedicationRequest): { resource: MedicationRequest; statusAfterCreate?: string } {
  return r.status && r.status !== "active" ? { resource: r, statusAfterCreate: r.status } : { resource: r };
}

function allergyWrite(row: ListItemRowInput, ctx: MapperContext, counters: Counters) {
  const a = adaptAllergy(strip(allergy.toFhir(row, ctx)), row);
  a.code = a.code ?? {};
  const full = fitConcept(a.code);
  const title = conceptTitle(a.code);
  if (!titleLongEnough(title)) return null;
  if (full) {
    addNote(a, `${FULL_NAME_PREFIX}${full}`);
    counters.cut++;
  }
  return { resource: a, title };
}

function medicationEntry(row: ListItemRowInput, counters: Counters): MedicationEntry | null {
  const { title, full } = fitTitle(row.text);
  if (!titleLongEnough(title)) return null;
  if (full) counters.cut++;
  const eie = row.status === "entered_in_error";
  const comments = [
    eie ? REMOVED_NOTE : null,
    clean(row.doseText) ? `Dose: ${clean(row.doseText)}` : null,
    clean(row.note),
    full ? `${FULL_NAME_PREFIX}${full}` : null,
  ].filter((x): x is string => !!x);
  const ended =
    row.status === "inactive"
      ? listDate(row.endDate)
      : eie
        ? (listDate(row.endDate) ?? listDate(toFhirDate(row.updatedAt ?? null)))
        : null;
  return {
    title,
    begdate: listDate(row.startDate),
    enddate: ended,
    comments: comments.length ? comments.join("\n") : null,
  };
}

function orderWrite(line: MedicationRequest, counters: Counters) {
  const r = strip(line);
  const concept = r.medicationCodeableConcept ?? { text: medOrder.UNNAMED_MEDICINE };
  r.medicationCodeableConcept = concept;
  const full = fitConcept(concept);
  if (full) {
    addNote(r, `${FULL_NAME_PREFIX}${full}`);
    counters.cut++;
  }
  return { ...adaptMedicationRequest(r), title: conceptTitle(concept) };
}

interface Counters {
  noStart: number;
  cut: number;
}

function report(kind: string, localId: string, rest: Omit<SendItemReport, "kind" | "localId">): ReportStep {
  return { via: "report", item: { kind, localId, ...rest } };
}

/**
 * The plan for one patient. `links` are every link on the connected server of the patient, its
 * list items, its derived records and its order lines (any resource type).
 */
export function buildSendPlan(
  data: SendPatientData,
  links: readonly ExternalLink[],
  ctx: MapperContext,
): SendPlan {
  const { patient } = data;
  const readiness = patientReadiness(patient);
  if (!readiness.ready) {
    return { ready: false, reasons: readiness.reasons, steps: [], notes: [], fills: { noStartDate: 0, cutTitles: 0 } };
  }

  const linksOf = (localId: string) => links.filter((l) => l.localId === localId);
  const steps: PlanStep[] = [];
  const counters: Counters = { noStart: 0, cut: 0 };

  const write = (
    kind: SendKind,
    localId: string,
    resourceType: string,
    when: Date | null,
    build: () => { resource: FhirResource; title: string; statusAfterCreate?: string } | null,
    enteredInError = false,
  ) => {
    const d = decide(linksOf(localId), { changedAt: when, enteredInError });
    if ("report" in d) return void steps.push(report(kind, localId, d.report));
    const built = build();
    if (!built) return void steps.push(report(kind, localId, { outcome: "not_sent", reason: PLAN_REASONS.shortTitle }));
    steps.push({ via: "fhir", kind, localId, resourceType, action: d.action, link: d.link, ...built });
  };

  // Patient
  write("patient", patient.id, SEND_RESOURCE_TYPE.patient, changedAt(patient.updatedAt), () => ({
    resource: adaptPatient(strip(patientToFhir(patient, ctx))),
    title: "",
  }));

  // Patient-row diagnosis (D3)
  const diagnosisId = patientFieldId(patient.id, PATIENT_FIELD.primaryDiagnosis);
  const diagnosis = patientConditions.diagnosisToFhir(patient, ctx);
  if (diagnosis) {
    write("diagnosis", diagnosisId, SEND_RESOURCE_TYPE.diagnosis, changedAt(patient.updatedAt), () => {
      const c = strip(diagnosis);
      c.code = c.code ?? {};
      if (!clean(c.code.text)) {
        c.code.text = (c.code.coding ?? []).map((x) => x.code).filter(Boolean).join(", ");
      }
      return fitCondition(c, patient.createdAt ?? null, ctx, counters);
    });
  } else if (linksOf(diagnosisId).some((l) => l.owned && !l.pending)) {
    steps.push(report("diagnosis", diagnosisId, { outcome: "unchanged", reason: PLAN_REASONS.diagnosisCleared }));
  }

  const items = data.listItems.filter((i) => i.patientId === patient.id).slice().sort(byCreated);
  const ofKind = (k: ListItemRowInput["kind"]) => items.filter((i) => i.kind === k);

  for (const row of ofKind("problem")) {
    write("problem", row.id, SEND_RESOURCE_TYPE.problem, changedAt(row.updatedAt), () =>
      problemWrite(row, ctx, counters), row.status === "entered_in_error");
  }
  for (const row of ofKind("allergy")) {
    write("allergy", row.id, SEND_RESOURCE_TYPE.allergy, changedAt(row.updatedAt), () =>
      allergyWrite(row, ctx, counters), row.status === "entered_in_error");
  }

  // Reported medicines: OpenEMR's own medication list, not FHIR (O7, V3, Q19).
  for (const row of ofKind("medication")) {
    const d = decide(linksOf(row.id), {
      changedAt: changedAt(row.updatedAt),
      enteredInError: row.status === "entered_in_error",
    });
    if ("report" in d) {
      steps.push(report("medication", row.id, d.report));
      continue;
    }
    const entry = medicationEntry(row, counters);
    if (!entry) {
      steps.push(report("medication", row.id, { outcome: "not_sent", reason: PLAN_REASONS.shortTitle }));
      continue;
    }
    steps.push({
      via: "openemr-medication",
      kind: "medication",
      localId: row.id,
      resourceType: SEND_RESOURCE_TYPE.medication,
      action: d.action,
      link: d.link,
      title: entry.title,
      entry,
    });
  }

  // Medicine-order lines (fhir-mapping.md → Medicine orders).
  const orders = data.medOrders
    .filter((o) => o.patientId === patient.id)
    .slice()
    .sort((a, b) => {
      const ta = parseTimestamp(a.orderDate ?? null)?.getTime() ?? 0;
      const tb = parseTimestamp(b.orderDate ?? null)?.getTime() ?? 0;
      return ta - tb || a.id.localeCompare(b.id);
    });
  for (const order of orders) {
    for (const line of medOrder.toFhir(order, ctx)) {
      const lineId = line.id as string;
      write("med_order", lineId, SEND_RESOURCE_TYPE.med_order, changedAt(order.updatedAt), () =>
        orderWrite(line, counters));
    }
  }

  // Surgeries: OpenEMR's own surgery list through P3-G (Procedure has no FHIR write, V4).
  for (const row of ofKind("surgery")) {
    const d = decide(linksOf(row.id), {
      changedAt: changedAt(row.updatedAt),
      enteredInError: row.status === "entered_in_error",
    });
    if ("report" in d) {
      steps.push(report("surgery", row.id, d.report));
      continue;
    }
    if (!titleLongEnough(row.text)) {
      steps.push(report("surgery", row.id, { outcome: "not_sent", reason: PLAN_REASONS.shortTitle }));
      continue;
    }
    steps.push({ via: "surgery", kind: "surgery", localId: row.id, item: row, link: d.link });
  }

  // Finished notes as documents through P3-G (D6).
  const finished = data.notes.filter((n) => n.patientId === patient.id && !n.draft);
  if (finished.length) steps.push({ via: "notes", notes: finished });

  // Family history and smoking, alcohol and other drug use: OpenEMR has no place for them, so
  // they go together in the Firstline summary document (Q17).
  const summaryId = summaryLocalId(patient.id);
  const summary = decideSummary(buildFirstlineSummary(patient, items), linksOf(summaryId), summaryId);
  if (summary.step) steps.push({ via: "summary", kind: "summary", localId: summaryId, summary: summary.summary, link: summary.link });
  else if (summary.report) steps.push({ via: "report", item: summary.report });

  // Never sent, with the reason from support.ts (D11).
  if (clean(patient.chiefComplaint ?? null)) {
    steps.push(report("chief_complaint", patientFieldId(patient.id, PATIENT_FIELD.chiefComplaint), {
      outcome: "not_sent",
      reason: PLAN_REASONS.chiefComplaint,
    }));
  }
  if (data.careTeamCount > 0) {
    steps.push(report("care_team", patientFieldId(patient.id, PATIENT_FIELD.careTeam), {
      outcome: "not_sent",
      reason: supportReason("care_team"),
    }));
  }
  for (const id of data.prescriptionIds) {
    steps.push(report("prescription", id, { outcome: "not_sent", reason: supportReason("prescription") }));
  }

  const fills: PlanFills = { noStartDate: counters.noStart, cutTitles: counters.cut };
  return { ready: true, reasons: [], steps, notes: fillNotes(fills), fills };
}

/** Every local id the plan may need links for (patient, items, derived records, order lines). */
export function planLocalIds(data: SendPatientData, ctx: MapperContext): string[] {
  const ids = new Set<string>([data.patient.id]);
  ids.add(patientFieldId(data.patient.id, PATIENT_FIELD.primaryDiagnosis));
  ids.add(summaryLocalId(data.patient.id));
  for (const i of data.listItems) ids.add(i.id);
  for (const o of data.medOrders) for (const line of medOrder.toFhir(o, ctx)) ids.add(line.id as string);
  return [...ids];
}
