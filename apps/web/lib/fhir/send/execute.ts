// lib/fhir/send/execute.ts
// Sends one patient: runs the plan's steps against OpenEMR in order and reports per item
// (README → Flows → Send, D10). The network and the link store are injected, so the tests drive
// it with an in-memory OpenEMR (fakeOpenEmr.ts) and an in-memory store.
//
// Errors (lib/fhir/remote/types.ts → RemoteErrorKind):
// - validation / version: the item is "refused" with the content-free summary; the job goes on.
// - not_found on update: the item "failed" (removed in OpenEMR); never created again.
// - transient: retried three times with backoff inside the step (Retry-After honoured); then
//   the patient stops here with status "paused" and the step parks the job (step.ts).
// - auth: SendStopped("Sign in to OpenEMR again"); connection: SendStopped (can't reach it).
// Server messages (`details.serverMessage`) may hold patient text: they never reach the report.

import { RemoteError, type CreateResult, type PrescriptionEntry } from "../remote/types";
import { pinRefusalMessage } from "../remote/pinnedCert";
import type { MapperContext, SendItemReport, SendPatientReport } from "../jobs/types";
import type { Bundle, FhirResource, Patient } from "../types";
import type { CodeableConcept } from "../mappers/fhirTypes";
import { derivedUuid, isUuid } from "../ids";
import { clean } from "../text";
import {
  buildSendPlan,
  CANCELLED_VERSION_MARK,
  conceptTitle,
  planLocalIds,
  PRESCRIPTION_REASONS,
  type CancelWrite,
  type FhirWrite,
  type LabsStep,
  type MedicationWrite,
  type NotesStep,
  type RefreshVitalsStep,
  type SendPatientData,
  type PlanFills,
  type SendPlan,
  type SummaryStep,
  type SurgeryStep,
} from "./plan";
import { documentCategoryPath, NOTE_REASONS } from "./notes";
import { sendSummary } from "./summary";
import { LABS_REASONS, sendLabs } from "./labs";
import { VITAL_REASONS, vitalKey } from "./visits";
import type { ExternalLink, LinkStore, SendClients, SendNotes, SendSurgery } from "./types";
import { pendingExternalId, SEND_RESOURCE_TYPE } from "./types";

export const STOP_MESSAGES = {
  auth: "Sign in to OpenEMR again",
  connection: "Can't reach OpenEMR; check the connection settings",
} as const;

export const ITEM_REASONS = {
  changedThere: "Changed in OpenEMR since Firstline last sent it; send again with overwrite to replace it",
  overwrote: "Replaced a change made in OpenEMR (overwrite was chosen)",
  goneThere: "No longer in OpenEMR (removed there?); not created again",
  patientNotAccepted: "Not sent: OpenEMR didn't accept the patient",
  recovered: "Found in OpenEMR after an interrupted send; linked, not created again",
  recoverAmbiguous:
    "An earlier send stopped mid-way and OpenEMR has more than one possible match; check OpenEMR before sending again",
  recoverCannot:
    "An earlier send stopped mid-way and Firstline can't check whether OpenEMR saved it; check OpenEMR before sending again",
} as const;

/** Wait before retry n (three retries after the first try). */
export const RETRY_DELAYS_MS: readonly number[] = [500, 1_000, 2_000];
/** Transient statuses where the server says it did nothing, so a create may simply be retried. */
const SAFE_RETRY_STATUSES = new Set([429, 503]);
/** How far before the pending link's time a found record may have changed (clock skew). */
const RECOVERY_SKEW_MS = 10 * 60_000;

export interface ExecuteDeps {
  clients: SendClients;
  links: LinkStore;
  sendNotes: SendNotes;
  sendSurgery: SendSurgery;
  overwrite: boolean;
  documentCategory: string;
  jobId: string;
  now: () => Date;
  /** Read before the rows were loaded: stored as each link's last_synced_at. */
  syncedAt: Date;
  /** Epoch ms after which no new write starts (at least one write always runs). */
  deadline: number;
  sleep?: (ms: number) => Promise<void>;
  retryDelaysMs?: readonly number[];
  /**
   * The sign-in may use OpenEMR's own prescription API (Q109: `grantsPrescriptionApi` of the
   * connection's granted scopes). Without it new prescription lines aren't sent ("sign in again");
   * lines sent before are still changed over FHIR.
   */
  prescriptionApi?: boolean;
}

export type ExecuteStatus =
  /** Every step ran (items may still be refused or failed). */
  | "done"
  /** A transient error outlasted the retries: try this patient again later. */
  | "paused"
  /** The step budget ran out: continue this patient in the next step. */
  | "out_of_time";

export interface ExecuteResult {
  status: ExecuteStatus;
  report: SendPatientReport;
  /** Content-free notes for the job report. */
  notes: string[];
  fills: PlanFills;
}

/** The job must stop (auth or connection). Carries what was done for this patient so far. */
export class SendStopped extends Error {
  /** Shown instead of the stock message (a refused trusted certificate, Q35), or null. */
  readonly reason: string | null;
  constructor(
    readonly kind: "auth" | "connection",
    readonly report: SendPatientReport | null = null,
    reason: string | null = null,
  ) {
    super(reason ?? STOP_MESSAGES[kind]);
    this.reason = reason;
    this.name = "SendStopped";
  }
}

class Pause extends Error {}
class OutOfTime extends Error {}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** True when two `meta.lastUpdated` values are the same instant. */
export function sameInstant(a: string, b: string): boolean {
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  return Number.isFinite(ta) && Number.isFinite(tb) ? ta === tb : a === b;
}

/** Point the resource's patient reference at the patient's id on the other server. */
function withPatient(resource: FhirResource, localPatientId: string, externalId: string | null): FhirResource {
  if (!externalId) return resource;
  const copy = structuredClone(resource) as unknown as Record<string, { reference?: string } | undefined>;
  for (const key of ["subject", "patient"]) {
    const ref = copy[key];
    if (ref?.reference === `Patient/${localPatientId}`) ref.reference = `Patient/${externalId}`;
  }
  return copy as unknown as FhirResource;
}

function refusedItem(kind: string, localId: string, err: RemoteError): SendItemReport {
  return { kind, localId, outcome: "refused", reason: `OpenEMR refused it: ${err.message}` };
}

function titleOf(resource: FhirResource): string {
  const r = resource as { code?: CodeableConcept; medicationCodeableConcept?: CodeableConcept };
  return conceptTitle(r.code ?? r.medicationCodeableConcept);
}

/**
 * `external_identifiers.local_id` that keeps an OpenEMR prescription Firstline stopped and replaced
 * (Q109: a changed dose can't be written into it) linked as sent from here, so a pull doesn't take
 * it in as a medicine: uuid v5 of `<line id>:replaced:<its OpenEMR id>`.
 */
export function replacedPrescriptionLocalId(lineId: string, externalId: string): string {
  return derivedUuid(`${lineId.toLowerCase()}:replaced:${externalId.toLowerCase()}`);
}

/** Dose texts compared as OpenEMR shows them (spaces collapsed). */
function sameDosage(a: string | null | undefined, b: string | null | undefined): boolean {
  return (clean(a) ?? "") === (clean(b) ?? "");
}

function sameText(a: string | undefined | null, b: string | undefined | null): boolean {
  const x = clean(a)?.toLowerCase();
  return !!x && x === clean(b)?.toLowerCase();
}

export async function sendPatient(
  data: SendPatientData,
  deps: ExecuteDeps,
  ctx: MapperContext,
): Promise<ExecuteResult> {
  const known = await deps.links.load(planLocalIds(data, ctx));
  return runPlan(buildSendPlan(data, known, ctx), data, known, deps);
}

/**
 * Run a plan built from `known` (the links it was built from). Exported for tests that adjust a
 * plan by hand; the step calls sendPatient.
 */
export async function runPlan(
  plan: SendPlan,
  data: SendPatientData,
  known: ExternalLink[],
  deps: ExecuteDeps,
): Promise<ExecuteResult> {
  const { fhir, api } = deps.clients;
  const { links } = deps;
  const sleep = deps.sleep ?? defaultSleep;
  const delays = deps.retryDelaysMs ?? RETRY_DELAYS_MS;
  const patientId = data.patient.id;
  const report: SendPatientReport = {
    patientId,
    ready: plan.ready,
    reasons: plan.reasons,
    externalId: null,
    items: [],
  };
  if (!plan.ready) return { status: "done", report, notes: [], fills: plan.fills };

  const settled = known.find((l) => l.localId === patientId && !l.pending) ?? null;
  let patientExt: { id: string; pid: string | null } | null = settled
    ? { id: settled.externalId, pid: settled.altId }
    : null;
  report.externalId = patientExt?.id ?? null;
  const linkedIds = new Set(known.filter((l) => !l.pending).map((l) => `${l.resourceType}|${l.externalId}`));
  /** OpenEMR id per (resource type, local id), from the links and from this run's writes. */
  const extOf = new Map(known.filter((l) => !l.pending).map((l) => [`${l.resourceType}|${l.localId}`, l.externalId]));
  /** Sent visits: local visit id → OpenEMR's visit id and number (`eid`, null until read). */
  const visits = new Map<string, { id: string; eid: string | null; owned: boolean }>();
  for (const l of known) {
    if (l.resourceType === SEND_RESOURCE_TYPE.visit && !l.pending) {
      visits.set(l.localId, { id: l.externalId, eid: l.altId && /^\d+$/.test(l.altId) ? l.altId : null, owned: l.owned });
    }
  }
  /** Visits whose vitals were written in this run (their versions are re-read afterwards). */
  const vitalsWritten = new Set<string>();

  let wrote = false;
  const startWrite = () => {
    if (wrote && deps.now().getTime() >= deps.deadline) throw new OutOfTime();
    wrote = true;
  };

  /** Run one request with the transient retries; maps auth / connection to SendStopped. */
  async function call<T>(fn: () => Promise<T>): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await fn();
      } catch (err) {
        if (!(err instanceof RemoteError)) throw err;
        if (err.kind === "auth") throw new SendStopped("auth");
        if (err.kind === "connection") throw new SendStopped("connection", null, pinRefusalMessage(err));
        if (err.kind !== "transient") throw err;
        if (attempt >= delays.length) throw new Pause();
        const wait = Math.max(delays[attempt], (err.details.retryAfter ?? 0) * 1000);
        if (deps.now().getTime() + wait > deps.deadline) {
          // No time left to wait in this step: the next step tries again straight away.
          throw new OutOfTime();
        }
        await sleep(wait);
      }
    }
  }

  async function readVersion(resourceType: string, id: string): Promise<string | null> {
    try {
      const r = await call(() => fhir.read(resourceType, id));
      return r.meta?.lastUpdated ?? null;
    } catch (err) {
      if (err instanceof RemoteError) return null;
      throw err;
    }
  }

  async function pid(): Promise<string> {
    if (!patientExt) throw new Error("send: patient has no OpenEMR id");
    if (!patientExt.pid) {
      const ext = patientExt;
      const value = await call(() => api.patientNumericId(ext.id));
      await links.touch(SEND_RESOURCE_TYPE.patient, patientId, { altId: value });
      ext.pid = value;
    }
    return patientExt.pid as string;
  }

  type Found =
    | { status: "found"; id: string; lastUpdated: string | null }
    | { status: "none" | "ambiguous" | "cannot" };

  /** Look for the record an interrupted create may have made (see types.ts, crash safety). */
  async function findInterrupted(
    kind: string,
    resourceType: string,
    link: ExternalLink,
    match: (r: FhirResource) => boolean,
    patientResource?: Patient,
  ): Promise<Found> {
    let bundle: Bundle;
    if (kind === "patient") {
      // The record number is stored as OpenEMR's pubpid (type PT), which its search reads as
      // `identifier`; without one, name and birth date.
      const name = patientResource?.name?.find((n) => n.use === "official") ?? patientResource?.name?.[0];
      const mrn = clean(patientResource?.identifier?.[0]?.value);
      if (!fhir.search) return { status: "cannot" };
      let params: Record<string, string>;
      if (mrn) params = { identifier: mrn };
      else if (name?.family && patientResource?.birthDate) {
        params = { family: name.family, birthdate: patientResource.birthDate };
        if (name.given?.[0]) params.given = name.given[0];
      } else return { status: "cannot" };
      const search = fhir.search.bind(fhir);
      bundle = await call(() => search("Patient", params));
    } else {
      if (!patientExt) return { status: "cannot" };
      const ext = patientExt.id;
      bundle = await call(() => fhir.searchByPatient(resourceType, ext));
    }
    // Unlinked records that look like ours. None at all: the create never landed. Exactly one
    // changed since the pending link (allowing for clock skew): ours. Anything else (an older
    // look-alike someone typed into OpenEMR, or several): ambiguous, so nothing is created or
    // linked by guesswork.
    const since = link.createdAt.getTime() - RECOVERY_SKEW_MS;
    const matches = (bundle.entry ?? [])
      .map((e) => e.resource)
      .filter((r): r is FhirResource & { id: string } => !!r && r.resourceType === resourceType && !!r.id)
      .filter((r) => !linkedIds.has(`${resourceType}|${r.id}`))
      .filter(match);
    if (matches.length === 0) return { status: "none" };
    const recent = matches.filter((r) => {
      const t = Date.parse(r.meta?.lastUpdated ?? "");
      return !Number.isFinite(t) || t >= since;
    });
    if (recent.length !== 1) return { status: "ambiguous" };
    return { status: "found", id: recent[0].id, lastUpdated: recent[0].meta?.lastUpdated ?? null };
  }

  /** Resolve a pending link: adopt the record, or clear the link so the create runs again. */
  async function recover(
    kind: string,
    resourceType: string,
    localId: string,
    link: ExternalLink,
    match: (r: FhirResource) => boolean,
    patientResource?: Patient,
  ): Promise<SendItemReport | "create"> {
    const found = await findInterrupted(kind, resourceType, link, match, patientResource);
    if (found.status === "found") {
      // Synced as of the interrupted send: a later edit here is sent next time.
      await links.save(resourceType, localId, {
        externalId: found.id,
        version: found.lastUpdated,
        syncedAt: link.createdAt,
      });
      linkedIds.add(`${resourceType}|${found.id}`);
      extOf.set(`${resourceType}|${localId}`, found.id);
      if (kind === "patient") patientExt = { id: found.id, pid: null };
      if (kind === "visit") visits.set(localId, { id: found.id, eid: null, owned: true });
      return { kind, localId, outcome: "created", reason: ITEM_REASONS.recovered };
    }
    if (found.status === "none") {
      await links.dropPending(resourceType, localId);
      return "create";
    }
    return {
      kind,
      localId,
      outcome: "failed",
      reason: found.status === "ambiguous" ? ITEM_REASONS.recoverAmbiguous : ITEM_REASONS.recoverCannot,
    };
  }

  /** OpenEMR's visit number for a sent visit, read once with its own API when not stored. */
  async function eidOf(visitId: string): Promise<string | null> {
    const v = visits.get(visitId);
    if (!v) return null;
    if (v.eid) return v.eid;
    if (!api.encounterNumber || !patientExt) return null;
    const lookup = api.encounterNumber.bind(api);
    const ext = patientExt.id;
    let eid: string | null = null;
    try {
      eid = await call(() => lookup(ext, v.id));
    } catch (err) {
      if (err instanceof RemoteError) return null;
      throw err;
    }
    v.eid = eid;
    if (eid && v.owned) await links.touch(SEND_RESOURCE_TYPE.visit, visitId, { altId: eid });
    return eid;
  }

  /** Point `encounter` at the visit's OpenEMR id, or drop it when the visit isn't there. */
  function withVisit(resource: FhirResource, visitId: string | undefined): { resource: FhirResource; missing: boolean } {
    if (!visitId) return { resource, missing: false };
    const v = visits.get(visitId);
    const copy = structuredClone(resource) as unknown as { encounter?: { reference?: string } };
    if (v) copy.encounter = { reference: `Encounter/${v.id}` };
    else delete copy.encounter;
    return { resource: copy as unknown as FhirResource, missing: !v };
  }

  /** How a record made by an interrupted create is recognised among the patient's records. */
  function matcherFor(step: FhirWrite, resource: FhirResource): (found: FhirResource) => boolean {
    if (step.kind === "patient") return (found) => matchesPatient(found as Patient, resource as Patient);
    if (step.match?.by === "visit") {
      const sent = resource as { period?: { start?: string }; reasonCode?: Array<{ text?: string }> };
      return (found) => {
        const f = found as { period?: { start?: string }; reasonCode?: Array<{ text?: string }> };
        return !!sent.period?.start && sameInstant(f.period?.start ?? "", sent.period.start) &&
          sameText(f.reasonCode?.[0]?.text, sent.reasonCode?.[0]?.text);
      };
    }
    if (step.match?.by === "vital") {
      const key = vitalKey(resource as never);
      return (found) => vitalKey(found as never) === key;
    }
    const title = step.title;
    if (step.kind === "prescription") {
      // Same name and dose text; a prescription Firstline stopped (replaced or removed) is never
      // the one being looked for.
      const wanted = (resource as { status?: string }).status;
      const dose = (resource as { dosageInstruction?: Array<{ text?: string }> }).dosageInstruction?.[0]?.text;
      return (found) => {
        const f = found as { status?: string; dosageInstruction?: Array<{ text?: string }> };
        return sameText(titleOf(found), title) && sameDosage(f.dosageInstruction?.[0]?.text, dose) &&
          (wanted === "cancelled" || f.status !== "stopped");
      };
    }
    return (found) => sameText(titleOf(found), title);
  }

  async function fhirStep(step: FhirWrite): Promise<SendItemReport> {
    const { kind, localId, resourceType } = step;
    const placed = withVisit(withPatient(step.resource, patientId, patientExt?.id ?? null), step.visitId);
    if (placed.missing && step.requiresVisit) {
      return { kind, localId, outcome: "not_sent", reason: VITAL_REASONS.visitNotSent };
    }
    const resource = placed.resource;
    const result = step.rxApi ? await prescriptionWrite(step, step.rxApi, resource) : await fhirWrite(step, resource);
    if ((result.outcome === "created" || result.outcome === "updated") && kind === "vital_sign" && step.visitId) {
      vitalsWritten.add(step.visitId);
    }
    if ((result.outcome === "created" || result.outcome === "updated") && kind === "visit" && result.reason === ITEM_REASONS.recovered) {
      await eidOf(localId);
    }
    if (placed.missing && !result.reason && (result.outcome === "created" || result.outcome === "updated")) {
      return { ...result, reason: PRESCRIPTION_REASONS.visitNotSent };
    }
    return result;
  }

  async function fhirWrite(step: FhirWrite, resource: FhirResource): Promise<SendItemReport> {
    const { kind, localId, resourceType } = step;
    const match = matcherFor(step, resource);

    if (step.action === "recover" && step.link) {
      const r = await recover(kind, resourceType, localId, step.link, match, kind === "patient" ? (resource as Patient) : undefined);
      if (r !== "create") return r;
    }

    if (step.action === "update" && step.link) {
      const link = step.link;
      let current: FhirResource;
      try {
        current = await call(() => fhir.read(resourceType, link.externalId));
      } catch (err) {
        if (err instanceof RemoteError && err.kind === "not_found") {
          return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
        }
        if (err instanceof RemoteError) return refusedItem(kind, localId, err);
        throw err;
      }
      const serverVersion = current.meta?.lastUpdated ?? null;
      const changedThere = !!link.version && !!serverVersion && !sameInstant(link.version, serverVersion);
      if (changedThere && !deps.overwrite) {
        return { kind, localId, outcome: "changed_there", reason: ITEM_REASONS.changedThere };
      }
      let result;
      try {
        result = await call(() => fhir.update({ ...resource, id: link.externalId } as FhirResource & { id: string }));
      } catch (err) {
        if (err instanceof RemoteError && err.kind === "not_found") {
          return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
        }
        if (err instanceof RemoteError) return refusedItem(kind, localId, err);
        throw err;
      }
      const version = result.lastUpdated ?? (await readVersion(resourceType, link.externalId));
      await links.touch(resourceType, localId, { version, syncedAt: deps.syncedAt });
      return changedThere
        ? { kind, localId, outcome: "updated", reason: ITEM_REASONS.overwrote }
        : { kind, localId, outcome: "updated" };
    }

    const status = step.statusAfterCreate;
    return createOnce(
      kind,
      resourceType,
      localId,
      () => fhir.create(resource),
      match,
      kind === "patient" ? (resource as Patient) : undefined,
      status
        ? async (created) => {
            // OpenEMR stores a created MedicationRequest as active: set the real status, re-read.
            try {
              const res = await call(() =>
                fhir.update({ ...resource, status, id: created.id } as FhirResource & { id: string }),
              );
              const version = res.lastUpdated ?? (await readVersion(resourceType, created.id));
              await links.touch(resourceType, localId, { version });
              return null;
            } catch (err) {
              if (err instanceof RemoteError) return `Created, but OpenEMR refused the status change: ${err.message}`;
              throw err;
            }
          }
        : undefined,
    );
  }

  /** The API's create of a prescription line, then a FHIR PUT for its status and a steady version. */
  function prescriptionCreate(step: FhirWrite, entry: PrescriptionEntry, resource: FhirResource, eid: string | null) {
    const { kind, localId, resourceType } = step;
    const createRx = api.createPrescription!.bind(api);
    return createOnce(
      kind,
      resourceType,
      localId,
      async () => createRx(await pid(), { ...entry, encounter: eid }),
      matcherFor(step, resource),
      undefined,
      async (created) => {
        // OpenEMR gives a row made through its own API no change time, so its FHIR
        // `meta.lastUpdated` is the time of each read until it is written once (V29). This PUT
        // sets the real status (created active) and a version later sends can compare.
        try {
          const res = await call(() => fhir.update({ ...resource, id: created.id } as FhirResource & { id: string }));
          const version = res.lastUpdated ?? (await readVersion(resourceType, created.id));
          await links.touch(resourceType, localId, { version });
          return null;
        } catch (err) {
          if (err instanceof RemoteError) return `Created, but OpenEMR refused the status change: ${err.message}`;
          throw err;
        }
      },
    );
  }

  /**
   * A prescription line (Q109). New: OpenEMR's own prescription API, so the dose shows on its
   * Prescriptions card (needs the sign-in's prescription permission). Changed: FHIR PUT on the
   * same record; when the dose or frequency changed, which only the API can write and it has no
   * update, the old record is stopped there and a new one added (the link moves to it; the old id
   * stays linked so a pull doesn't take it in).
   */
  async function prescriptionWrite(step: FhirWrite, entry: PrescriptionEntry, resource: FhirResource): Promise<SendItemReport> {
    const { kind, localId, resourceType } = step;
    const canApi = deps.prescriptionApi === true && !!api.createPrescription;
    if (step.action === "recover" && step.link) {
      const r = await recover(kind, resourceType, localId, step.link, matcherFor(step, resource));
      if (r !== "create") return r;
    }
    if (step.action !== "update" || !step.link) {
      if (!canApi) return { kind, localId, outcome: "not_sent", reason: PRESCRIPTION_REASONS.signInAgain };
      const eid = step.visitId ? await eidOf(step.visitId) : null;
      return prescriptionCreate(step, entry, resource, eid);
    }

    const link = step.link;
    const status = (resource as { status?: string }).status;
    if (!canApi || !api.readPrescription || !api.stopPrescription || status === "cancelled" || !patientExt) {
      return fhirWrite(step, resource);
    }
    let row: { dosage: string | null; active: boolean } | null;
    try {
      row = await call(() => api.readPrescription!(link.externalId));
    } catch (err) {
      if (err instanceof RemoteError) return refusedItem(kind, localId, err);
      throw err;
    }
    if (!row) return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
    if (sameDosage(row.dosage, entry.dosage)) return fhirWrite(step, resource);

    // Changed there since Firstline last wrote it: same rule as any update.
    let current: FhirResource;
    try {
      current = await call(() => fhir.read(resourceType, link.externalId));
    } catch (err) {
      if (err instanceof RemoteError && err.kind === "not_found") return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
      if (err instanceof RemoteError) return refusedItem(kind, localId, err);
      throw err;
    }
    const serverVersion = current.meta?.lastUpdated ?? null;
    const changedThere = !!link.version && !!serverVersion && !sameInstant(link.version, serverVersion);
    if (changedThere && !deps.overwrite) return { kind, localId, outcome: "changed_there", reason: ITEM_REASONS.changedThere };

    // The line's link turns pending (a rerun after a crash looks for the new record by name and
    // dose, which the old one doesn't have), the old record stays linked as Firstline's, is
    // stopped, then the new one is added.
    const patientUuid = patientExt.id;
    try {
      await links.save(resourceType, localId, { externalId: pendingExternalId(localId), version: null, syncedAt: deps.syncedAt });
      await links.save(resourceType, replacedPrescriptionLocalId(localId, link.externalId), {
        externalId: link.externalId,
        altId: link.altId,
        version: null,
        syncedAt: deps.syncedAt,
      });
      linkedIds.add(`${resourceType}|${link.externalId}`);
      if (row.active) await call(() => api.stopPrescription!(link.externalId, patientUuid));
    } catch (err) {
      if (err instanceof RemoteError && err.kind === "not_found") return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
      if (err instanceof RemoteError) return refusedItem(kind, localId, err);
      throw err;
    }
    const eid = step.visitId ? await eidOf(step.visitId) : null;
    const made = await prescriptionCreate(step, entry, resource, eid);
    if (made.outcome !== "created") return made;
    return { kind, localId, outcome: "updated", reason: made.reason ?? PRESCRIPTION_REASONS.replaced };
  }

  /**
   * Create with a pending link first and the id stored right after the answer. A transient
   * failure that may have landed (timeout, network, 500) is looked for before trying again;
   * only 429 and 503 (the server says it did nothing) are retried straight away.
   */
  async function createOnce(
    kind: string,
    resourceType: string,
    localId: string,
    doCreate: () => Promise<CreateResult>,
    match: (r: FhirResource) => boolean,
    patientResource?: Patient,
    afterCreate?: (created: CreateResult) => Promise<string | null>,
  ): Promise<SendItemReport> {
    let created: CreateResult | null = null;
    for (let attempt = 0; !created; attempt++) {
      const markedAt = deps.now();
      await links.markPending(resourceType, localId);
      try {
        created = await doCreate();
      } catch (err) {
        if (!(err instanceof RemoteError)) throw err; // a crash: the pending link stays
        if (err.kind === "auth") throw new SendStopped("auth");
        if (err.kind === "connection") throw new SendStopped("connection", null, pinRefusalMessage(err));
        if (err.kind !== "transient") {
          // Refused (or not found): nothing was made there.
          await links.dropPending(resourceType, localId);
          return err.kind === "not_found"
            ? { kind, localId, outcome: "failed", reason: `OpenEMR answered: ${err.message}` }
            : refusedItem(kind, localId, err);
        }
        if (!SAFE_RETRY_STATUSES.has(err.details.status ?? 0)) {
          const pendingLink: ExternalLink = {
            resourceType,
            localId,
            externalId: "",
            altId: null,
            version: null,
            lastSyncedAt: null,
            owned: true,
            pending: true,
            createdAt: markedAt,
          };
          const r = await recover(kind, resourceType, localId, pendingLink, match, patientResource);
          if (r !== "create") {
            if (r.outcome === "failed") throw new Pause(); // can't tell yet: keep the pending link
            return r;
          }
        }
        if (attempt >= delays.length) throw new Pause();
        const wait = Math.max(delays[attempt], (err.details.retryAfter ?? 0) * 1000);
        if (deps.now().getTime() + wait > deps.deadline) throw new OutOfTime();
        await sleep(wait);
      }
    }
    await links.save(resourceType, localId, {
      externalId: created.id,
      altId: created.altId,
      version: created.lastUpdated,
      syncedAt: deps.syncedAt,
    });
    linkedIds.add(`${resourceType}|${created.id}`);
    extOf.set(`${resourceType}|${localId}`, created.id);
    if (kind === "patient") patientExt = { id: created.id, pid: created.altId };
    if (kind === "visit") visits.set(localId, { id: created.id, eid: created.altId && /^\d+$/.test(created.altId) ? created.altId : null, owned: true });
    if (!created.lastUpdated && (kind !== "medication" || isUuid(created.id))) {
      const version = await readVersion(resourceType, created.id);
      if (version) await links.touch(resourceType, localId, { version });
    }
    const note = afterCreate ? await afterCreate(created) : null;
    return note ? { kind, localId, outcome: "created", reason: note } : { kind, localId, outcome: "created" };
  }

  async function medicationStep(step: MedicationWrite): Promise<SendItemReport> {
    const { kind, localId, resourceType, entry } = step;
    let patientNumber: string;
    try {
      patientNumber = await pid();
    } catch (err) {
      if (err instanceof RemoteError) return refusedItem(kind, localId, err);
      throw err;
    }

    if (step.action === "recover" && step.link) {
      const r = await recover(kind, resourceType, localId, step.link, (found) => sameText(titleOf(found), entry.title));
      if (r !== "create") return r;
    }

    if (step.action === "update" && step.link) {
      const link = step.link;
      let changedThere = false;
      // The medication list reads back over FHIR as MedicationRequest (V3): compare its version
      // when the stored id is its FHIR id and a version was stored.
      if (link.version && isUuid(link.externalId)) {
        try {
          const current = await call(() => fhir.read(resourceType, link.externalId));
          const v = current.meta?.lastUpdated ?? null;
          changedThere = !!v && !sameInstant(link.version, v);
        } catch (err) {
          if (err instanceof RemoteError && err.kind === "not_found") {
            return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
          }
          if (!(err instanceof RemoteError)) throw err;
        }
      }
      if (changedThere && !deps.overwrite) {
        return { kind, localId, outcome: "changed_there", reason: ITEM_REASONS.changedThere };
      }
      let result;
      try {
        result = await call(() => api.updateMedication(patientNumber, link.externalId, entry));
      } catch (err) {
        if (err instanceof RemoteError && err.kind === "not_found") {
          return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
        }
        if (err instanceof RemoteError) return refusedItem(kind, localId, err);
        throw err;
      }
      const version =
        result.lastUpdated ?? (isUuid(link.externalId) ? await readVersion(resourceType, link.externalId) : null);
      await links.touch(resourceType, localId, { version, syncedAt: deps.syncedAt });
      return changedThere
        ? { kind, localId, outcome: "updated", reason: ITEM_REASONS.overwrote }
        : { kind, localId, outcome: "updated" };
    }

    return createOnce(
      kind,
      resourceType,
      localId,
      () => api.createMedication(patientNumber, entry),
      (found) => sameText(titleOf(found), entry.title),
    );
  }

  async function surgeryStep(step: SurgeryStep): Promise<SendItemReport> {
    const ext = patientExt!.id;
    try {
      const patientNumber = await pid();
      return await call(() =>
        deps.sendSurgery({
          api,
          fhir,
          links,
          pid: patientNumber,
          patientExternalId: ext,
          item: step.item,
          link: step.link,
          overwrite: deps.overwrite,
          jobId: deps.jobId,
          now: deps.now,
        }),
      );
    } catch (err) {
      if (err instanceof RemoteError) return refusedItem("surgery", step.localId, err);
      throw err;
    }
  }

  async function notesStep(step: NotesStep): Promise<SendItemReport[]> {
    const ext = patientExt!.id;
    try {
      const patientNumber = await pid();
      // Notes of a sent visit go inside it (D6, V23); a note whose visit wasn't sent goes untied.
      const noteVisits: Record<string, string | null> = {};
      for (const n of step.notes) {
        if (n.encounterId) noteVisits[n.id] = await eidOf(n.encounterId);
      }
      return await call(() =>
        deps.sendNotes({
          api,
          links,
          patient: {
            id: patientId,
            firstName: data.patient.firstName ?? null,
            lastName: data.patient.lastName ?? null,
            mrn: data.patient.mrn ?? null,
          },
          pid: patientNumber,
          patientExternalId: ext,
          notes: step.notes,
          noteVisits,
          category: deps.documentCategory,
          jobId: deps.jobId,
          now: deps.now,
        }),
      );
    } catch (err) {
      if (err instanceof RemoteError) return step.notes.map((n) => refusedItem("note", n.id, err));
      throw err;
    }
  }

  /**
   * Set when the notes found the document category missing or uploads refused: the summary goes
   * the same way (one reason, no upload into nowhere).
   */
  let documentsStopped: string | null = null;
  const categoryMissing = NOTE_REASONS.categoryMissing(documentCategoryPath(deps.documentCategory));
  const isDocumentStop = (i: SendItemReport) =>
    i.outcome === "not_sent" &&
    !!i.reason &&
    (i.reason === categoryMissing || (i.reason.startsWith("Not sent: ") && i.reason.endsWith("Check OpenEMR's document upload settings")));

  async function summaryStep(step: SummaryStep): Promise<SendItemReport> {
    if (documentsStopped) return { kind: step.kind, localId: step.localId, outcome: "not_sent", reason: documentsStopped };
    try {
      const patientNumber = await pid();
      return await call(() =>
        sendSummary({
          api,
          links,
          localId: step.localId,
          pid: patientNumber,
          patient: {
            firstName: data.patient.firstName ?? null,
            lastName: data.patient.lastName ?? null,
            mrn: data.patient.mrn ?? null,
          },
          summary: step.summary,
          link: step.link,
          category: deps.documentCategory,
          now: deps.now,
        }),
      );
    } catch (err) {
      if (err instanceof RemoteError) return refusedItem(step.kind, step.localId, err);
      throw err;
    }
  }

  /** A prescription line removed in Firstline after it was sent: cancelled there (Q38). */
  async function cancelStep(step: CancelWrite): Promise<SendItemReport> {
    const { kind, localId, resourceType, link } = step;
    let current: FhirResource;
    try {
      current = await call(() => fhir.read(resourceType, link.externalId));
    } catch (err) {
      if (err instanceof RemoteError && err.kind === "not_found") return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
      if (err instanceof RemoteError) return refusedItem(kind, localId, err);
      throw err;
    }
    const serverVersion = current.meta?.lastUpdated ?? null;
    const changedThere = !!link.version && !!serverVersion && !sameInstant(link.version, serverVersion);
    if (changedThere && !deps.overwrite) return { kind, localId, outcome: "changed_there", reason: ITEM_REASONS.changedThere };
    const c = current as unknown as Record<string, unknown>;
    const body = {
      resourceType,
      id: link.externalId,
      status: "cancelled",
      intent: c.intent ?? "order",
      subject: c.subject,
      medicationCodeableConcept: c.medicationCodeableConcept,
      ...(c.category ? { category: c.category } : {}),
      ...(c.dosageInstruction ? { dosageInstruction: c.dosageInstruction } : {}),
      ...(c.encounter ? { encounter: c.encounter } : {}),
    } as unknown as FhirResource & { id: string };
    try {
      await call(() => fhir.update(body));
    } catch (err) {
      if (err instanceof RemoteError && err.kind === "not_found") return { kind, localId, outcome: "failed", reason: ITEM_REASONS.goneThere };
      if (err instanceof RemoteError) return refusedItem(kind, localId, err);
      throw err;
    }
    await links.touch(resourceType, localId, { version: CANCELLED_VERSION_MARK, syncedAt: deps.syncedAt });
    return { kind, localId, outcome: "updated", reason: PRESCRIPTION_REASONS.removed };
  }

  /**
   * Vitals of one visit and time share one vitals form in OpenEMR (V21), so writing one can move
   * the others' `meta.lastUpdated`. Re-read them after this run's writes, so the next send doesn't
   * mistake Firstline's own writes for a change made in OpenEMR.
   */
  async function refreshVitals(step: RefreshVitalsStep): Promise<void> {
    if (!vitalsWritten.has(step.visitId)) return;
    for (const localId of step.localIds) {
      const id = extOf.get(`${SEND_RESOURCE_TYPE.vital_sign}|${localId}`);
      if (!id) continue;
      const version = await readVersion(SEND_RESOURCE_TYPE.vital_sign, id);
      if (version) await links.touch(SEND_RESOURCE_TYPE.vital_sign, localId, { version });
    }
  }

  async function labsStep(step: LabsStep): Promise<SendItemReport> {
    if (documentsStopped) return { kind: step.kind, localId: step.localId, outcome: "not_sent", reason: documentsStopped };
    const eid = await eidOf(step.visitId);
    if (!eid) return { kind: step.kind, localId: step.localId, outcome: "not_sent", reason: LABS_REASONS.visitNotSent };
    try {
      const patientNumber = await pid();
      return await call(() =>
        sendLabs({
          api,
          links,
          pid: patientNumber,
          eid,
          patient: {
            firstName: data.patient.firstName ?? null,
            lastName: data.patient.lastName ?? null,
            mrn: data.patient.mrn ?? null,
          },
          doc: step.doc,
          link: step.link,
          category: deps.documentCategory,
          now: deps.now,
        }),
      );
    } catch (err) {
      if (err instanceof RemoteError) return refusedItem(step.kind, step.localId, err);
      throw err;
    }
  }

  let stopReason: string | null = null;
  try {
    for (const step of plan.steps) {
      if (step.via === "report") {
        report.items.push(step.item);
        continue;
      }
      if (step.via === "refresh-vitals") {
        await refreshVitals(step);
        continue;
      }
      if (stopReason) {
        const skipped =
          step.via === "notes"
            ? step.notes.map((n) => ({ kind: "note", localId: n.id }))
            : [{ kind: step.kind, localId: step.localId }];
        for (const s of skipped) report.items.push({ ...s, outcome: "not_sent", reason: stopReason });
        continue;
      }
      startWrite();
      switch (step.via) {
        case "fhir": {
          const item = await fhirStep(step);
          report.items.push(item);
          if (step.kind === "patient") {
            report.externalId = patientExt?.id ?? null;
            if (!patientExt) stopReason = ITEM_REASONS.patientNotAccepted;
          }
          break;
        }
        case "openemr-medication":
          report.items.push(await medicationStep(step));
          break;
        case "surgery":
          report.items.push(await surgeryStep(step));
          break;
        case "notes": {
          const noteItems = await notesStep(step);
          report.items.push(...noteItems);
          documentsStopped = noteItems.find(isDocumentStop)?.reason ?? null;
          break;
        }
        case "summary":
          report.items.push(await summaryStep(step));
          break;
        case "fhir-cancel":
          report.items.push(await cancelStep(step));
          break;
        case "labs":
          report.items.push(await labsStep(step));
          break;
      }
    }
  } catch (err) {
    if (err instanceof Pause) return { status: "paused", report, notes: plan.notes, fills: plan.fills };
    if (err instanceof OutOfTime) return { status: "out_of_time", report, notes: plan.notes, fills: plan.fills };
    if (err instanceof SendStopped) throw new SendStopped(err.kind, report, err.reason);
    throw err;
  }
  return { status: "done", report, notes: plan.notes, fills: plan.fills };
}

function matchesPatient(found: Patient, sent: Patient): boolean {
  const mrn = clean(sent.identifier?.[0]?.value);
  if (mrn && (found.identifier ?? []).some((i) => clean(i.value) === mrn)) {
    return !sent.birthDate || found.birthDate === sent.birthDate;
  }
  if (!found.birthDate || found.birthDate !== sent.birthDate) return false;
  const a = found.name?.find((n) => n.use === "official") ?? found.name?.[0];
  const b = sent.name?.find((n) => n.use === "official") ?? sent.name?.[0];
  return sameText(a?.family, b?.family) && sameText(a?.given?.[0], b?.given?.[0]);
}
