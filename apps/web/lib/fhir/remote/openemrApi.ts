// lib/fhir/remote/openemrApi.ts
// OpenEMR's own (non-FHIR) API, for what its FHIR API can't write (D20, O11): note documents,
// the surgery list and the medication list. Same sign-in, address checks and refresh-token
// handling as the FHIR client (connection.ts → openEmrHttpFor), and the same typed errors
// (errors.ts → RemoteError). Bodies are never logged: they hold patient text.
//
// What 8.6.0 answers (fhir-mapping.md → V3, V13, V14, V17; checked again by P3-G on the test
// server, 2026-12-13):
//   - GET  /patient/:puuid                → {data: {pid, last_updated, …}} (pid is a number)
//   - POST /patient/:pid/document?path=   → 200 `true` with no id; field `document`, numeric pid.
//     A refused file (type not on the allow-list, empty) → 404 with no body. A category that
//     doesn't exist → 200 `true` as well, but the file is stored with no category and never
//     shows: only a listing afterwards tells (send/notes.ts checks).
//   - POST …/document?path=&eid=          → the same, tied to that visit (V23: context.encounter);
//     only the visit number OpenEMR gave for this patient's visit is passed.
//   - GET  /patient/:puuid/encounter/:euuid → {data: {eid, euuid, …}}: the visit number (V19).
//   - GET  /patient/:pid/document?path=   → a bare array of {id, filename, mimetype, docdate,
//     hash}; an empty category AND a missing one → 404 with no body.
//   - POST /patient/:pid/surgery|medication → 201 {id} (the row id only). The row's uuid, which
//     is its FHIR Procedure / MedicationRequest id, comes from GET …/:id.
//   - PUT  /patient/:pid/surgery|medication/:id → 200 {id}; takes the numeric row id (a uuid
//     answers 404). It rewrites title, begdate, enddate and diagnosis (a left-out date is
//     cleared). `comments` is neither stored on create nor on update.
//   - GET  /patient/:pid/surgery|medication → a bare array of rows ({id, uuid, title, begdate,
//     enddate, date, modifydate, …}); 8.6.0 answers [] when empty, 7.0.x 404.
//   - begdate / enddate must be `Y-m-d H:i:s` (`Y-m-d` → 400) or left out.
//   - POST /prescription → 201 {data: {id, uuid}} (V29): uuid is its FHIR MedicationRequest id.
//     Stored active; `dosage` (the card's Details), `drug_dosage_instructions`, `start_date`,
//     `txDate` (required, no default), `encounter` (the visit number) are kept; `date_added` (the
//     card's Filled) can't be set. No update route: FHIR PUT changes status, name and the dose text
//     FHIR reads, never `dosage`. GET /prescription/:uuid → {data: {dosage, active, …}}; unknown →
//     400 {"validationErrors":{"uuid":…}}. DELETE /prescription/:uuid?patient_uuid= → 200, sets
//     active 0 (reads back stopped).

import type { RemoteResponse, RequestInit } from "./http";
import { errorFromNetwork, errorFromResponse } from "./errors";
import { RemoteError, type CreateResult, type OpenEmrApi, type PrescriptionEntry, type UpdateResult } from "./types";

/** What this module needs from connection.ts → OpenEmrHttp (only `request`). */
export interface OpenEmrRequester {
  /** Path relative to OpenEMR's own API base; doesn't throw on error statuses. */
  request(method: string, path: string, init?: RequestInit): Promise<RemoteResponse>;
}

/** One row of OpenEMR's surgery or medication list, as its own API returns it. */
export interface OpenEmrListRow {
  /** Numeric row id, as text (what PUT takes). */
  id: string;
  /** The row's uuid = its FHIR Procedure / MedicationRequest id; null on rows older than uuids. */
  uuid: string | null;
  title: string;
  /** `Y-m-d H:i:s` or null. */
  begdate: string | null;
  enddate: string | null;
  /** Created, in OpenEMR's local time without a zone (`Y-m-d H:i:s`). */
  date: string | null;
  /** Last change, same format. Changes on every update: the surgery's version (D10). */
  modifydate: string | null;
}

/** Extra reads send/surgeries.ts uses when the API offers them (the real one does). */
export interface OpenEmrApiLists {
  listSurgeries(pid: string): Promise<OpenEmrListRow[]>;
  /** null when the row isn't there (removed in OpenEMR). */
  getSurgery(pid: string, id: string): Promise<OpenEmrListRow | null>;
  /**
   * The patient's own-API `last_updated` (local time, no zone). Paired with the FHIR Patient's
   * `meta.lastUpdated` (with a zone) it gives OpenEMR's clock offset for its list dates.
   */
  patientLocalUpdatedAt(patientUuid: string): Promise<string | null>;
}

export type OpenEmrApiClient = OpenEmrApi & OpenEmrApiLists;

export function hasListReads(api: OpenEmrApi): api is OpenEmrApi & OpenEmrApiLists {
  const a = api as Partial<OpenEmrApiLists>;
  return typeof a.listSurgeries === "function" && typeof a.getSurgery === "function";
}

type ListType = "surgery" | "medication";

const LIST_WHAT: Record<ListType, string> = { surgery: "Surgery", medication: "Medication" };
const DATE_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC = /^\d{1,18}$/;

function asText(v: unknown): string | null {
  if (typeof v === "string" && v) return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

/** OpenEMR's numeric patient id, checked before it goes into a path. */
function checkPid(pid: string): string {
  if (!NUMERIC.test(String(pid))) throw new RemoteError("validation", "OpenEMR patient number isn't numeric");
  return String(pid);
}

function checkRowId(id: string): string {
  if (!NUMERIC.test(String(id)) && !UUID.test(String(id))) throw new RemoteError("validation", "Not an OpenEMR list id");
  return String(id);
}

/** A date for a list entry: `Y-m-d H:i:s`, or left out. Anything else is a bug upstream. */
function listDateOrNull(value: string | null | undefined, field: string): string | null {
  if (value == null || value === "") return null;
  if (!DATE_TIME.test(value)) throw new RemoteError("validation", `${field} must be Y-m-d H:i:s (V17)`, { fields: [field] });
  return value;
}

/** The form OpenEMR's multipart parser reads; the file name is ASCII-safe by construction. */
function multipart(field: string, fileName: string, mimeType: string, body: Uint8Array) {
  const boundary = `----FirstlineBoundary${crypto.randomUUID().replace(/-/g, "")}`;
  const safeName = fileName.replace(/["\\\r\n]/g, "_");
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${field}"; filename="${safeName}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`,
    "utf8",
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: new Uint8Array(Buffer.concat([head, Buffer.from(body), tail])),
  };
}

function rowFrom(raw: unknown): OpenEmrListRow | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = asText(r.id);
  if (!id) return null;
  return {
    id,
    uuid: asText(r.uuid),
    title: typeof r.title === "string" ? r.title : "",
    begdate: asText(r.begdate),
    enddate: asText(r.enddate),
    date: asText(r.date),
    modifydate: asText(r.modifydate),
  };
}

/** OpenEMR's own API answers are sometimes bare, sometimes wrapped in `{data: …}`. */
function unwrap(json: unknown): unknown {
  if (json && typeof json === "object" && !Array.isArray(json) && "data" in (json as Record<string, unknown>)) {
    const keys = Object.keys(json as Record<string, unknown>);
    if (keys.includes("validationErrors") || keys.includes("internalErrors") || keys.length === 1) {
      return (json as Record<string, unknown>).data;
    }
  }
  return json;
}

function parseJson(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The id from a list create answer (`{id: 54}`, or wrapped in `data`). */
export function readListCreateAnswer(text: string): string | null {
  const json = unwrap(parseJson(text));
  if (json && typeof json === "object" && !Array.isArray(json)) return asText((json as Record<string, unknown>).id);
  return asText(json);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The JSON OpenEMR's `POST /api/prescription` takes for one line (fixed category and intent). */
export function prescriptionBody(pid: string, entry: PrescriptionEntry): Record<string, string> {
  const date = entry.startDate && DATE.test(entry.startDate) ? entry.startDate : null;
  const body: Record<string, string> = {
    patient_id: pid,
    drug: entry.drug,
    usage_category: "community",
    usage_category_title: "Home/Community",
    request_intent: "order",
    request_intent_title: "Order",
    // txDate is required with no default; OpenEMR's own FHIR create uses today when unknown.
    txDate: date ?? new Date().toISOString().slice(0, 10),
  };
  if (date) body.start_date = date;
  if (entry.dosage) body.dosage = entry.dosage;
  if (entry.instructions) body.drug_dosage_instructions = entry.instructions;
  if (entry.rxnormCode) body.rxnorm_drugcode = entry.rxnormCode;
  if (entry.note) body.note = entry.note;
  if (entry.encounter != null && entry.encounter !== "") {
    if (!NUMERIC.test(String(entry.encounter))) throw new RemoteError("validation", "OpenEMR visit number isn't numeric");
    body.encounter = String(entry.encounter);
  }
  return body;
}

export function createOpenEmrApi(http: OpenEmrRequester): OpenEmrApiClient {
  async function call(what: string, method: string, path: string, init?: RequestInit): Promise<{ res: RemoteResponse; text: string }> {
    let res: RemoteResponse;
    try {
      res = await http.request(method, path, init);
    } catch (e) {
      throw errorFromNetwork(what, e);
    }
    const text = await res.text().catch(() => "");
    return { res, text };
  }

  async function json(what: string, method: string, path: string, body?: unknown): Promise<{ status: number; text: string }> {
    const { res, text } = await call(what, method, path, {
      headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
    return { status: res.status, text };
  }

  async function listRows(type: ListType, pid: string): Promise<OpenEmrListRow[]> {
    const what = `${LIST_WHAT[type]} list`;
    const { res, text } = await call(what, "GET", `patient/${checkPid(pid)}/${type}`, { headers: { Accept: "application/json" } });
    // 7.0.x answers an empty list with 404 and no body (V8).
    if (res.status === 404 && !text.trim()) return [];
    if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
    const data = unwrap(parseJson(text));
    if (!Array.isArray(data)) throw new RemoteError("connection", `${what}: the answer isn't a list`);
    return data.map(rowFrom).filter((r): r is OpenEmrListRow => r !== null);
  }

  async function getRow(type: ListType, pid: string, id: string): Promise<OpenEmrListRow | null> {
    const what = `${LIST_WHAT[type]} read`;
    const { res, text } = await call(what, "GET", `patient/${checkPid(pid)}/${type}/${checkRowId(id)}`, {
      headers: { Accept: "application/json" },
    });
    if (res.status === 404) return null;
    if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
    return rowFrom(unwrap(parseJson(text)));
  }

  /** The numeric row id PUT needs, from a uuid (FHIR id) or a numeric id. null: not there. */
  async function rowNumber(type: ListType, pid: string, id: string): Promise<string | null> {
    checkRowId(id);
    if (NUMERIC.test(id)) return id;
    const row = (await listRows(type, pid)).find((r) => r.uuid?.toLowerCase() === id.toLowerCase());
    return row?.id ?? null;
  }

  async function createRow(
    type: ListType,
    pid: string,
    entry: { title: string; begdate?: string | null; enddate?: string | null },
  ): Promise<CreateResult> {
    const what = `${LIST_WHAT[type]} create`;
    const body: Record<string, string> = { title: entry.title };
    const begdate = listDateOrNull(entry.begdate, "begdate");
    const enddate = listDateOrNull(entry.enddate, "enddate");
    if (begdate) body.begdate = begdate;
    if (enddate) body.enddate = enddate;
    const { text } = await json(what, "POST", `patient/${checkPid(pid)}/${type}`, body);
    const rowId = readListCreateAnswer(text);
    if (!rowId) throw new RemoteError("connection", `${what}: the answer has no id`);
    // The create answer has only the row id; the uuid (its FHIR id) needs a read. If that read
    // fails, the row id still identifies it for later updates.
    let row: OpenEmrListRow | null = null;
    try {
      row = await getRow(type, pid, rowId);
    } catch (e) {
      if (e instanceof RemoteError && e.kind === "auth") throw e;
    }
    return { id: row?.uuid ?? rowId, altId: rowId, lastUpdated: null };
  }

  async function updateRow(
    type: ListType,
    pid: string,
    id: string,
    entry: { title: string; begdate?: string | null; enddate?: string | null },
  ): Promise<UpdateResult> {
    const what = `${LIST_WHAT[type]} update`;
    const number = await rowNumber(type, pid, id);
    if (!number) throw new RemoteError("not_found", `${what}: not found (404)`, { status: 404 });
    const body: Record<string, string | null> = {
      title: entry.title,
      begdate: listDateOrNull(entry.begdate, "begdate"),
      enddate: listDateOrNull(entry.enddate, "enddate"),
    };
    await json(what, "PUT", `patient/${checkPid(pid)}/${type}/${number}`, body);
    return { id, lastUpdated: null };
  }

  return {
    async patientNumericId(patientUuid) {
      if (!UUID.test(patientUuid)) throw new RemoteError("validation", "Patient lookup: not a patient uuid");
      const what = "Patient lookup";
      const { res, text } = await call(what, "GET", `patient/${patientUuid}`, { headers: { Accept: "application/json" } });
      // 8.6.0 answers an unknown uuid with 400 {"validationErrors":{"uuid":…}}.
      if (res.status === 400 && /"uuid"/.test(text)) throw new RemoteError("not_found", `${what}: not found in OpenEMR`, { status: 400, fields: ["uuid"] });
      if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
      const data = unwrap(parseJson(text)) as Record<string, unknown> | null;
      const pid = asText(data && typeof data === "object" ? data.pid : null);
      if (!pid || !NUMERIC.test(pid)) throw new RemoteError("connection", `${what}: the answer has no patient number`);
      return pid;
    },

    async patientLocalUpdatedAt(patientUuid) {
      if (!UUID.test(patientUuid)) return null;
      const { res, text } = await call("Patient read", "GET", `patient/${patientUuid}`, { headers: { Accept: "application/json" } });
      if (res.status < 200 || res.status >= 300) throw errorFromResponse("Patient read", res.status, res.headers, text);
      const data = unwrap(parseJson(text)) as Record<string, unknown> | null;
      return asText(data && typeof data === "object" ? data.last_updated : null);
    },

    async uploadDocument(pid, category, fileName, body, mimeType, opts) {
      const what = "Document upload";
      const form = multipart("document", fileName, mimeType, body);
      // `eid` ties the document to a visit (V23): always the number OpenEMR answered for this
      // patient's visit (create answer or visit lookup).
      const eidText = opts?.eid != null && opts.eid !== "" ? String(opts.eid) : null;
      if (eidText && !NUMERIC.test(eidText)) throw new RemoteError("validation", "OpenEMR visit number isn't numeric");
      const eid = eidText ? `&eid=${eidText}` : "";
      const { res, text } = await call(
        what,
        "POST",
        `patient/${checkPid(pid)}/document?path=${encodeURIComponent(category)}${eid}`,
        { headers: { Accept: "application/json", "Content-Type": form.contentType }, body: form.body, timeoutMs: 120_000 },
      );
      if (res.status === 404 && !text.trim()) {
        // OpenEMR's "declined" answer: a type not on its upload allow-list, an empty file, or a
        // failed store. Not "not found": the patient was checked first (400 Invalid pid).
        throw new RemoteError(
          "validation",
          `${what} refused (404): OpenEMR didn't accept the file (its type isn't allowed for uploads there, or it couldn't be stored)`,
          { status: 404 },
        );
      }
      if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
      if (parseJson(text) !== true) {
        throw new RemoteError("validation", `${what}: OpenEMR didn't confirm the upload`, { status: res.status });
      }
    },

    async listDocuments(pid, category) {
      const what = "Document list";
      const { res, text } = await call(what, "GET", `patient/${checkPid(pid)}/document?path=${encodeURIComponent(category)}`, {
        headers: { Accept: "application/json" },
      });
      // An empty category (and a missing one) answers 404 with no body (V13).
      if (res.status === 404 && !text.trim()) return [];
      if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
      const data = unwrap(parseJson(text));
      if (!Array.isArray(data)) throw new RemoteError("connection", `${what}: the answer isn't a list`);
      return data
        .map((d) => {
          const r = (d ?? {}) as Record<string, unknown>;
          const id = asText(r.id);
          const filename = typeof r.filename === "string" ? r.filename : null;
          return id && filename ? { id, filename, docdate: asText(r.docdate) } : null;
        })
        .filter((d): d is { id: string; filename: string; docdate: string | null } => d !== null);
    },

    async encounterNumber(patientUuid, encounterUuid) {
      if (!UUID.test(patientUuid) || !UUID.test(encounterUuid)) throw new RemoteError("validation", "Visit lookup: not a uuid");
      const what = "Visit lookup";
      const { res, text } = await call(what, "GET", `patient/${patientUuid}/encounter/${encounterUuid}`, {
        headers: { Accept: "application/json" },
      });
      if (res.status === 404) return null;
      if (res.status === 400 && /"uuid"|"euuid"|"puuid"/.test(text)) return null;
      if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
      const data = unwrap(parseJson(text)) as Record<string, unknown> | null;
      const eid = asText(data && typeof data === "object" ? (data.eid ?? data.encounter) : null);
      return eid && NUMERIC.test(eid) ? eid : null;
    },

    async createPrescription(pid, entry) {
      const what = "Prescription create";
      const body = prescriptionBody(checkPid(pid), entry);
      const { text } = await json(what, "POST", "prescription", body);
      const data = unwrap(parseJson(text)) as Record<string, unknown> | null;
      const uuid = asText(data && typeof data === "object" ? data.uuid : null);
      if (!uuid || !UUID.test(uuid)) throw new RemoteError("connection", `${what}: the answer has no id`);
      return { id: uuid, altId: asText(data?.id), lastUpdated: null };
    },

    async readPrescription(uuid) {
      if (!UUID.test(uuid)) throw new RemoteError("validation", "Prescription read: not a uuid");
      const what = "Prescription read";
      const { res, text } = await call(what, "GET", `prescription/${uuid}`, { headers: { Accept: "application/json" } });
      if (res.status === 404) return null;
      if (res.status === 400 && /"uuid"/.test(text)) return null;
      if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
      const data = unwrap(parseJson(text)) as Record<string, unknown> | null;
      if (!data || typeof data !== "object") return null;
      return { uuid, dosage: typeof data.dosage === "string" ? data.dosage : null, active: String(data.active) === "1" };
    },

    async stopPrescription(uuid, patientUuid) {
      if (!UUID.test(uuid) || !UUID.test(patientUuid)) throw new RemoteError("validation", "Prescription stop: not a uuid");
      const what = "Prescription stop";
      const { res, text } = await call(what, "DELETE", `prescription/${uuid}?patient_uuid=${patientUuid}`, {
        headers: { Accept: "application/json" },
      });
      if (res.status === 400 && /"uuid"/.test(text)) throw new RemoteError("not_found", `${what}: not found in OpenEMR`, { status: 400 });
      if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text);
    },

    createSurgery: (pid, entry) => createRow("surgery", pid, entry),
    updateSurgery: (pid, id, entry) => updateRow("surgery", pid, id, entry),
    createMedication: (pid, entry) => createRow("medication", pid, entry),
    updateMedication: (pid, id, entry) => updateRow("medication", pid, id, entry),
    listSurgeries: (pid) => listRows("surgery", pid),
    async getSurgery(pid, id) {
      const number = await rowNumber("surgery", pid, id);
      return number ? getRow("surgery", pid, number) : null;
    },
  };
}
