// lib/fhir/pull/step.ts
// The `pull` job step (P3-B, D7). One job row, advanced in steps within the step budget; the stage
// lives in the cursor, so a step that dies (deploy, closed tab) is picked up where it stopped:
//
//   start      asks OpenEMR for a bulk export (`_since` = the last finished pull's server time).
//   poll       asks for the export's status, never before the time OpenEMR asked for (Retry-After,
//              or the client's backoff). Waits inside the step while the budget allows, otherwise
//              returns and polls again on the next step.
//   download   streams each manifest file to object storage under the job's prefix
//              (`<env>/data-exchange/uploads/<job id>/pull/…`, next to where a file import keeps
//              its upload), one file at a time. Contents are never logged.
//   medicines  8.6.0's export carries no MedicationRequest lines (V16): for every exported patient
//              (and, on later pulls, every patient already linked to this server) it reads
//              `MedicationRequest?patient=<id>` and stores the results as one more NDJSON file
//              per step. Skipped when the export had medicine lines itself (7.0.x).
//   documents  Phase 4 (Q79): DocumentReference lines whose attachment is only a `url` to
//              OpenEMR's Binary get the file read and put inline (`attachment.data`): plain text
//              (the import makes a note of it) and what may be a PDF or an image (the import makes
//              a patient file, reading the real type from the bytes; up to the patient-file size
//              limit). A file Firstline already has from an earlier pull isn't read again; one too
//              large or refused keeps its link with a status the import reports. Firstline's own
//              files (names starting "Firstline ") are never read: the import skips them (V16).
//              One object per step, like the medicines; the original files are dropped at the end.
//   plan       gzips the stored files into one NDJSON object (the parser reads gzip by its magic
//              bytes) and runs the Phase 2 import plan on it unchanged, with the connection's base
//              URL as the source system. The job then waits at awaiting_confirmation like a file
//              import; the import's apply and undo steps take it from there (registry.ts).
//
// A later pull where OpenEMR reports nothing new ends here as done, with a note, and moves the
// connection's last pull time. Otherwise the time moves when the apply step finishes
// (recordPullDone in job.ts, called from the runner's after-step hook).

import { createWriteStream, type WriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";
import type { FhirJob } from "@/db/schema/dataExchange";
import type { JobCounts, JobReport, StepContext, StepFunction, StepResult } from "../jobs/types";
import { IMPORT_LIMITS } from "../jobs/api";
import { linesWithOffsets, type ImportObjectStore } from "../import/store";
import { ndjsonLines } from "../remote/export";
import { RemoteError } from "../remote/types";
import { pinRefusalMessage } from "../remote/pinnedCert";
import { connectionSystem } from "../send/step";
import { IMPORTED_FILE_MAX_BYTES, mayBeFile, PULL_FILE_STATUS_URL, type PullFileStatus } from "../import/files";
import type { PullClient, PullCursor, PullJobOptions, PullStepDeps, PullSummary, StoredFile } from "./types";

/** Transient errors in a row before the pull gives up. */
export const MAX_TRANSIENT = 5;
/** Kept free at the end of the budget for saving the step. */
export const MARGIN_MS = 500;
/** Longest wait after a transient error. */
const MAX_BACKOFF_MS = 5 * 60_000;
/** Largest plain-text document read inline (bigger ones keep their link; the import counts them). */
export const MAX_DOCUMENT_BYTES = 512 * 1024;

type DocAttachment = {
  url?: string;
  data?: string;
  contentType?: string;
  title?: string;
  size?: number;
  extension?: Array<{ url: string; valueCode?: string }>;
};
type DocLine = {
  resourceType?: unknown;
  id?: unknown;
  content?: Array<{ attachment?: DocAttachment }>;
  description?: string;
};

/**
 * What the documents stage reads for a DocumentReference whose file is only linked (not
 * inline), never for Firstline's own files: "text" for plain text (made a note), "file" for
 * what may be a PDF or an image (made a patient file, Q79; the import reads the real type from
 * the bytes), else null.
 */
export function documentToRead(r: DocLine): "text" | "file" | null {
  if (r?.resourceType !== "DocumentReference") return null;
  const a = r.content?.[0]?.attachment;
  if (!a || !a.url || a.data) return null;
  const name = a.title ?? r.description ?? "";
  if (/^Firstline /i.test(name)) return null;
  if (/^text\/plain\b/i.test(a.contentType ?? "")) return "text";
  return mayBeFile(a.contentType) ? "file" : null;
}

/** A DocumentReference whose plain-text file is only linked (not inline), and not Firstline's own. */
export function needsDocumentText(r: DocLine): boolean {
  return documentToRead(r) === "text";
}

function markFile(a: DocAttachment, status: PullFileStatus) {
  a.extension = [...(a.extension ?? []).filter((e) => e.url !== PULL_FILE_STATUS_URL), { url: PULL_FILE_STATUS_URL, valueCode: status }];
}

export const PULL_MESSAGES = {
  noConnection: "No OpenEMR server is connected; connect one and start a new pull",
  connectionChanged: "The OpenEMR connection changed since this pull was started; start a new pull",
  noPullSignIn: "Pulling isn't set up for this connection",
  filesGone: "The pulled files were removed; start a new pull",
  auth: "OpenEMR refused Firstline's pull sign-in. Check that the Firstline pull client is enabled in OpenEMR (Admin → System → API Clients).",
  unreachable: "OpenEMR couldn't be reached; start the pull again later",
  gaveUp: "OpenEMR didn't answer after several tries; start the pull again later",
  retrying: "OpenEMR didn't answer; trying again shortly",
  tooLarge: "The export is larger than an import may be",
  nothingNew: "Nothing changed in OpenEMR since the last pull.",
} as const;

export const STAGE_NOTES = {
  start: "Asking OpenEMR for an export",
  poll: "Waiting for OpenEMR to finish the export",
  download: "Downloading the export",
  medicines: "Reading medicines per patient",
  documents: "Reading documents",
  plan: "Preparing the preview",
} as const;

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function write(stream: WriteStream, text: string) {
  if (!stream.write(text)) await once(stream, "drain");
}

async function close(stream: WriteStream) {
  await new Promise<void>((resolve, reject) => stream.end((e?: Error | null) => (e ? reject(e) : resolve())));
}

function safeType(type: string): string {
  return /^[A-Za-z]{1,64}$/.test(type) ? type : "Resource";
}

/** Object keys under the job's prefix. Deterministic, so a replayed step overwrites its own objects. */
export function pullKeys(prefix: string) {
  return {
    file: (index: number, type: string) => `${prefix}/${String(index).padStart(3, "0")}-${safeType(type)}.ndjson`,
    medicines: (fromPatient: number) => `${prefix}/medicines-${String(fromPatient).padStart(6, "0")}.ndjson`,
    patients: `${prefix}/patients.txt`,
    combined: `${prefix}/import.ndjson.gz`,
  };
}

/** Reads an object as lines (ids, NDJSON) without holding more than one line at a time. */
async function* objectLines(objects: ImportObjectStore, key: string): AsyncGenerator<string> {
  for await (const { line } of linesWithOffsets(await objects.readFrom(key, 0), 0)) {
    if (line.trim()) yield line;
  }
}

function changedSince(lastUpdated: string | undefined, since: string | null): boolean {
  if (!since || !lastUpdated) return true;
  const a = Date.parse(lastUpdated);
  const b = Date.parse(since);
  return Number.isNaN(a) || Number.isNaN(b) || a >= b;
}

export function makePullStep(deps: PullStepDeps): StepFunction<PullCursor | Record<string, unknown>> {
  const sleep = deps.sleep ?? defaultSleep;

  return async function pullStep(job: FhirJob, ctx: StepContext): Promise<StepResult<PullCursor | Record<string, unknown>>> {
    const deadline = ctx.now().getTime() + ctx.budgetMs;
    const left = () => deadline - ctx.now().getTime();
    const options = (job.options ?? {}) as unknown as PullJobOptions;
    const since = options.since ?? null;
    const cursor: PullCursor = { stage: "start", ...((job.cursor as PullCursor | null) ?? {}) };
    const prefix = job.fileKey;
    if (!prefix) throw new Error(PULL_MESSAGES.filesGone);
    const keys = pullKeys(prefix);
    const objects = deps.objects;

    const connection = await deps.store.connection();
    if (!connection) throw new Error(PULL_MESSAGES.noConnection);
    const system = connectionSystem(connection);
    if (
      connection.id !== options.connectionId ||
      (job.connectionId && job.connectionId !== connection.id) ||
      (options.sourceSystem && options.sourceSystem !== system)
    ) {
      throw new Error(PULL_MESSAGES.connectionChanged);
    }
    if (!connection.pullClientId || !connection.pullPrivateKeyEnc) throw new Error(PULL_MESSAGES.noPullSignIn);

    let client: PullClient | null = null;
    const remote = async () => (client ??= await deps.client(connection));

    const summary = (): PullSummary => ({
      since,
      exportStartedAt: cursor.exportStartedAt ?? null,
      files: (cursor.stored ?? []).length,
      medicineSearches: cursor.medicineSearches ?? 0,
    });

    const counts = (): JobCounts => ({
      files: (cursor.stored ?? []).length,
      filesListed: (cursor.files ?? []).length,
      lines: (cursor.stored ?? []).reduce((n, f) => n + f.lines, 0),
      patients: cursor.patientCount ?? 0,
      medicineSearches: cursor.medicineSearches ?? 0,
    });

    const stageNote = (): string => {
      if (cursor.stage === "download" && cursor.files) {
        return `${STAGE_NOTES.download} (${Math.min((cursor.fileIndex ?? 0) + 1, cursor.files.length)} of ${cursor.files.length} files)`;
      }
      if (cursor.stage === "medicines" && cursor.patientCount) {
        return `${STAGE_NOTES.medicines} (${cursor.medIndex ?? 0} of ${cursor.patientCount} patients)`;
      }
      if (cursor.stage === "documents" && cursor.docTotal) {
        return `${STAGE_NOTES.documents} (${cursor.docIndex ?? 0} of ${cursor.docTotal})`;
      }
      return STAGE_NOTES[cursor.stage];
    };

    /** Not done yet: save the cursor, show where it is. */
    const progress = (): StepResult<PullCursor> => ({
      cursor,
      done: false,
      counts: counts(),
      report: { byType: {}, pull: summary(), notes: [stageNote()] },
      error: (cursor.transient ?? 0) > 0 ? PULL_MESSAGES.retrying : null,
    });

    /** Waits for `cursor.notBefore` within the budget. False when the wait outlasts this step. */
    const myTurn = async (): Promise<boolean> => {
      if (!cursor.notBefore) return true;
      const wait = Date.parse(cursor.notBefore) - ctx.now().getTime();
      if (wait <= 0) return true;
      const room = left() - MARGIN_MS;
      if (wait > room) {
        // Hold the request a little rather than letting an eager client call straight back.
        if (room > 0) await sleep(room);
        return false;
      }
      await sleep(wait);
      return true;
    };

    const dir = await mkdtemp(join(tmpdir(), "fhir-pull-"));
    try {
      for (;;) {
        switch (cursor.stage) {
          case "start": {
            const handle = await (await remote()).startExport(since ? { since } : {});
            cursor.statusUrl = handle.statusUrl;
            cursor.exportStartedAt = handle.startedAt;
            cursor.transient = 0;
            cursor.notBefore = null;
            cursor.stage = "poll";
            continue;
          }

          case "poll": {
            if (!(await myTurn())) return progress();
            const poll = await (await remote()).pollExport({
              statusUrl: cursor.statusUrl ?? "",
              startedAt: cursor.exportStartedAt ?? ctx.now().toISOString(),
            });
            cursor.transient = 0;
            if (poll.state === "running") {
              cursor.notBefore = new Date(ctx.now().getTime() + poll.retryAfter * 1000).toISOString();
              continue;
            }
            if (poll.state === "failed") throw new Error(`OpenEMR couldn't finish the export (${poll.message})`);
            cursor.files = poll.files.map((f) => ({ type: f.type, url: f.url }));
            // Without a transactionTime (not OpenEMR), the request time is the safe side for _since.
            cursor.transactionTime = poll.transactionTime ?? cursor.exportStartedAt ?? null;
            cursor.fileIndex = 0;
            cursor.stored = [];
            cursor.exportedMedicines = 0;
            cursor.bytes = 0;
            cursor.notBefore = null;
            cursor.stage = "download";
            await deps.store.mergeOptions(job.id, { transactionTime: cursor.transactionTime });
            continue;
          }

          case "download": {
            const files = cursor.files ?? [];
            while ((cursor.fileIndex ?? 0) < files.length) {
              if (left() <= MARGIN_MS) return progress();
              if (!(await myTurn())) return progress();
              const index = cursor.fileIndex ?? 0;
              const file = files[index];
              const local = join(dir, `file-${index}.ndjson`);
              const out = createWriteStream(local);
              let lines = 0;
              let bytes = 0;
              try {
                const stream = await (await remote()).downloadExportFile(file.url);
                for await (const line of ndjsonLines(stream)) {
                  lines++;
                  bytes += Buffer.byteLength(line) + 1;
                  if ((cursor.bytes ?? 0) + bytes > IMPORT_LIMITS.maxUnzippedBytes) throw new Error(PULL_MESSAGES.tooLarge);
                  await write(out, line + "\n");
                }
              } finally {
                await close(out);
              }
              cursor.transient = 0;
              if (lines > 0) {
                const key = keys.file(index, file.type);
                await objects.upload(key, local, "application/fhir+ndjson");
                cursor.stored = [...(cursor.stored ?? []).filter((f) => f.key !== key), { key, type: file.type, lines }];
                cursor.bytes = (cursor.bytes ?? 0) + bytes;
                if (file.type === "MedicationRequest") cursor.exportedMedicines = (cursor.exportedMedicines ?? 0) + lines;
              }
              await rm(local, { force: true });
              cursor.fileIndex = index + 1;
            }
            await listPatients();
            cursor.files = [];
            cursor.stage = "medicines";
            continue;
          }

          case "medicines": {
            const total = cursor.patientCount ?? 0;
            if ((cursor.medIndex ?? 0) < total) {
              if (left() <= MARGIN_MS) return progress();
              if (!(await myTurn())) return progress();
              await searchMedicines();
              if ((cursor.medIndex ?? 0) < total) return progress();
            }
            if (cursor.patientsKey) {
              await objects.remove(cursor.patientsKey).catch(() => undefined);
              cursor.patientsKey = null;
            }
            cursor.stage = "documents";
            continue;
          }

          case "documents": {
            if (cursor.docKeys === undefined) await listDocuments();
            if (cursor.docKeys && (cursor.docIndex ?? 0) < (cursor.docTotal ?? 0)) {
              if (left() <= MARGIN_MS) return progress();
              if (!(await myTurn())) return progress();
              await readDocuments();
              if ((cursor.docIndex ?? 0) < (cursor.docTotal ?? 0)) return progress();
            }
            if (cursor.docKeys) {
              // Every DocumentReference line now lives in the rewritten objects.
              for (const key of cursor.docKeys) await objects.remove(key).catch(() => undefined);
              cursor.stored = (cursor.stored ?? []).filter((f) => !cursor.docKeys!.includes(f.key));
              cursor.docKeys = null;
            }
            cursor.stage = "plan";
            continue;
          }

          case "plan": {
            // The plan reads everything in one go: start it with most of a budget.
            if (left() < ctx.budgetMs / 2) return progress();
            return await plan();
          }
        }
      }
    } catch (err) {
      if (!(err instanceof RemoteError)) throw err;
      if (err.kind === "transient") {
        cursor.transient = (cursor.transient ?? 0) + 1;
        if (cursor.transient > MAX_TRANSIENT) {
          await deps.store.setConnectionError(connection.id, PULL_MESSAGES.gaveUp);
          throw new Error(PULL_MESSAGES.gaveUp);
        }
        const waitMs = Math.min((err.details.retryAfter ?? 2 ** cursor.transient) * 1000, MAX_BACKOFF_MS);
        cursor.notBefore = new Date(ctx.now().getTime() + waitMs).toISOString();
        return progress();
      }
      if (err.kind === "auth") {
        await deps.store.setConnectionError(connection.id, PULL_MESSAGES.auth);
        throw new Error(PULL_MESSAGES.auth);
      }
      if (err.kind === "connection") {
        // A refused trusted certificate (Q35) says so; anything else reads "couldn't be reached".
        const reason = pinRefusalMessage(err) ?? PULL_MESSAGES.unreachable;
        await deps.store.setConnectionError(connection.id, reason);
        throw new Error(reason);
      }
      // err.message is content-free (remote/errors.ts); the server's words stay in details.
      throw new Error(`OpenEMR refused part of the pull (${err.message})`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }

    /** Patients whose medicines are read: everyone in the export, plus known ones on a later pull. */
    async function listPatients(): Promise<void> {
      cursor.medIndex = 0;
      cursor.medicineSearches = cursor.medicineSearches ?? 0;
      if ((cursor.exportedMedicines ?? 0) > 0) {
        cursor.patientCount = 0;
        cursor.patientsKey = null;
        return;
      }
      const ids = new Set<string>();
      for (const f of cursor.stored ?? []) {
        if (f.type !== "Patient") continue;
        for await (const line of objectLines(objects, f.key)) {
          try {
            const r = JSON.parse(line) as { resourceType?: unknown; id?: unknown };
            if (r.resourceType === "Patient" && typeof r.id === "string" && r.id) ids.add(r.id);
          } catch {
            // The import reports unreadable lines; nothing to search for here.
          }
        }
      }
      if (since) for (const id of await deps.store.knownPatientIds(system)) ids.add(id);
      cursor.patientCount = ids.size;
      if (ids.size === 0) {
        cursor.patientsKey = null;
        return;
      }
      const local = join(dir, "patients.txt");
      const out = createWriteStream(local);
      for (const id of ids) await write(out, id + "\n");
      await close(out);
      await objects.upload(keys.patients, local, "text/plain");
      cursor.patientsKey = keys.patients;
    }

    /** Medicines for patients from medIndex on, until the budget is used; one object per call. */
    async function searchMedicines(): Promise<void> {
      if (!cursor.patientsKey) {
        cursor.medIndex = cursor.patientCount ?? 0;
        return;
      }
      const ids: string[] = [];
      for await (const line of objectLines(objects, cursor.patientsKey)) ids.push(line.trim());
      cursor.patientCount = ids.length;
      const from = cursor.medIndex ?? 0;
      const lines: string[] = [];
      let failure: unknown = null;
      while ((cursor.medIndex ?? 0) < ids.length && left() > MARGIN_MS) {
        const id = ids[cursor.medIndex ?? 0];
        try {
          const bundle = await (await remote()).searchByPatient("MedicationRequest", id);
          for (const e of bundle.entry ?? []) {
            const r = e.resource;
            if (!r || r.resourceType !== "MedicationRequest") continue;
            if (changedSince(r.meta?.lastUpdated, since)) lines.push(JSON.stringify(r));
            else cursor.medicinesUnchanged = (cursor.medicinesUnchanged ?? 0) + 1;
          }
          cursor.transient = 0;
        } catch (err) {
          if (err instanceof RemoteError && (err.kind === "validation" || err.kind === "not_found")) {
            cursor.medicineFailures = (cursor.medicineFailures ?? 0) + 1;
          } else {
            failure = err;
            break;
          }
        }
        cursor.medIndex = (cursor.medIndex ?? 0) + 1;
        cursor.medicineSearches = (cursor.medicineSearches ?? 0) + 1;
      }
      // Keep what this step read even when a search failed half way.
      if (lines.length) {
        const local = join(dir, `medicines-${from}.ndjson`);
        const out = createWriteStream(local);
        for (const l of lines) await write(out, l + "\n");
        await close(out);
        const key = keys.medicines(from);
        await objects.upload(key, local, "application/fhir+ndjson");
        cursor.stored = [
          ...(cursor.stored ?? []).filter((f) => f.key !== key),
          { key, type: "MedicationRequest", lines: lines.length },
        ];
        await rm(local, { force: true });
      }
      if (failure) throw failure;
    }

    /**
     * The DocumentReference files to rewrite and how many lines they hold. null when no line needs
     * its text read (nothing to rewrite) or the client can't read files.
     */
    async function listDocuments(): Promise<void> {
      const client = await remote();
      const files = (cursor.stored ?? []).filter((f) => f.type === "DocumentReference");
      let total = 0;
      let needed = 0;
      if (client.readBinary) {
        for (const f of files) {
          for await (const line of objectLines(objects, f.key)) {
            total++;
            try {
              if (documentToRead(JSON.parse(line) as DocLine)) needed++;
            } catch {
              // Unreadable lines are reported by the import.
            }
          }
        }
      }
      cursor.docKeys = needed > 0 ? files.map((f) => f.key) : null;
      cursor.docTotal = needed > 0 ? total : 0;
      cursor.docIndex = 0;
      cursor.docRead = cursor.docRead ?? 0;
      cursor.docFailures = cursor.docFailures ?? 0;
    }

    /**
     * Rewrites DocumentReference lines from docIndex on, until the budget is used; one object per
     * call, written line by line (a file can be several megabytes). Plain text and files are put
     * inline (`attachment.data`); a file already brought in by an earlier import or pull isn't
     * read again (the import matches it), and one that can't be read keeps its link with a status
     * saying why (PULL_FILE_STATUS_URL).
     */
    async function readDocuments(): Promise<void> {
      const client = await remote();
      const keysToRead = cursor.docKeys ?? [];
      const from = cursor.docIndex ?? 0;
      // Files this server already has (same OpenEMR document id): left as they are.
      const candidates: string[] = [];
      {
        let i = 0;
        for (const key of keysToRead) {
          for await (const line of objectLines(objects, key)) {
            if (i++ < from) continue;
            try {
              const r = JSON.parse(line) as DocLine;
              if (documentToRead(r) === "file" && typeof r.id === "string") candidates.push(r.id);
            } catch {
              // The import reports unreadable lines.
            }
          }
        }
      }
      const linked = candidates.length && deps.store.linkedIds
        ? await deps.store.linkedIds(system, "DocumentReference", candidates)
        : new Set<string>();

      const local = join(dir, `documents-${from}.ndjson`);
      const stream = createWriteStream(local);
      let written = 0;
      let index = 0;
      let failure: unknown = null;
      try {
        outer: for (const key of keysToRead) {
          for await (const line of objectLines(objects, key)) {
            if (index < from) {
              index++;
              continue;
            }
            if (left() <= MARGIN_MS) break outer;
            let text = line;
            try {
              const r = JSON.parse(line) as DocLine;
              const kind = documentToRead(r);
              if (kind && client.readBinary && !(kind === "file" && linked.has(String(r.id)))) {
                const a = r.content![0].attachment!;
                try {
                  if (kind === "text") {
                    const file = await client.readBinary(a.url!, MAX_DOCUMENT_BYTES);
                    if (file.tooLarge || !/^text\/plain\b/i.test(file.contentType ?? "text/plain")) {
                      cursor.docFailures = (cursor.docFailures ?? 0) + 1;
                    } else {
                      a.data = Buffer.from(file.bytes).toString("base64");
                      a.size = file.bytes.byteLength;
                      text = JSON.stringify(r);
                      cursor.docRead = (cursor.docRead ?? 0) + 1;
                    }
                  } else {
                    const file = await client.readBinary(a.url!, IMPORTED_FILE_MAX_BYTES);
                    const inlineBytes = Math.ceil(file.bytes.byteLength / 3) * 4;
                    if (file.tooLarge) {
                      markFile(a, "too_large");
                    } else if ((cursor.bytes ?? 0) + inlineBytes > IMPORT_LIMITS.maxUnzippedBytes * 0.9) {
                      // Room for the rest of the pull: the import can read only so much in one go.
                      markFile(a, "not_read");
                      cursor.fileOverLimit = (cursor.fileOverLimit ?? 0) + 1;
                    } else {
                      a.data = Buffer.from(file.bytes).toString("base64");
                      a.size = file.bytes.byteLength;
                      cursor.bytes = (cursor.bytes ?? 0) + inlineBytes;
                      cursor.fileRead = (cursor.fileRead ?? 0) + 1;
                    }
                    text = JSON.stringify(r);
                  }
                  cursor.transient = 0;
                } catch (err) {
                  if (err instanceof RemoteError && (err.kind === "validation" || err.kind === "not_found")) {
                    if (kind === "text") cursor.docFailures = (cursor.docFailures ?? 0) + 1;
                    else {
                      markFile(a, "not_read");
                      text = JSON.stringify(r);
                    }
                  } else {
                    failure = err;
                    break outer;
                  }
                }
              }
            } catch {
              // Not JSON: passed on as it is; the import reports it.
            }
            await write(stream, text + "\n");
            written++;
            index++;
          }
        }
      } finally {
        await close(stream);
      }
      cursor.docIndex = index;
      if (written) {
        const key = `${prefix}/documents-${String(from).padStart(6, "0")}.ndjson`;
        await objects.upload(key, local, "application/fhir+ndjson");
        cursor.stored = [...(cursor.stored ?? []).filter((f) => f.key !== key), { key, type: "DocumentReference", lines: written }];
      }
      await rm(local, { force: true });
      if (failure) throw failure;
    }

    async function plan(): Promise<StepResult<PullCursor | Record<string, unknown>>> {
      const stored: StoredFile[] = cursor.stored ?? [];
      const info = summary();
      const transactionTime = cursor.transactionTime ?? null;
      await deps.store.mergeOptions(job.id, { pull: info, transactionTime });
      const notes: string[] = [];
      if (cursor.medicineFailures) {
        notes.push(`Medicines couldn't be read for some patients. (${cursor.medicineFailures})`);
      }
      if (cursor.docFailures) {
        notes.push(`Some plain-text documents couldn't be read from OpenEMR (too large or refused). (${cursor.docFailures})`);
      }
      if (cursor.fileOverLimit) {
        notes.push(`Some files were left out to keep this pull within its size limit. (${cursor.fileOverLimit})`);
      }
      const total = stored.reduce((n, f) => n + f.lines, 0);

      if (total === 0) {
        await deps.store.markPulled(connection!.id, transactionTime, ctx.now());
        const report: JobReport = { byType: {}, pull: info, notes: [PULL_MESSAGES.nothingNew, ...notes] };
        return { cursor: null, done: true, nextStatus: "done", counts: { resources: 0, ...counts() }, report };
      }

      const local = join(dir, "import.ndjson.gz");
      const gzip = createGzip();
      const written = pipeline(gzip, createWriteStream(local));
      for (const f of stored) {
        for await (const chunk of await objects.readFrom(f.key, 0)) {
          if (!gzip.write(chunk)) await once(gzip, "drain");
        }
      }
      gzip.end();
      await written;
      await objects.upload(keys.combined, local, "application/gzip");
      await rm(local, { force: true });

      const planJob: FhirJob = {
        ...job,
        fileKey: keys.combined,
        options: { ...(job.options ?? {}), sourceSystem: system, transactionTime, pull: info },
      };
      const result = await deps.plan(planJob, ctx);

      // The staged plan (`<combined>.plan.ndjson`) is all the apply step needs.
      for (const f of stored) await objects.remove(f.key).catch(() => undefined);
      await objects.remove(keys.combined).catch(() => undefined);

      const report: JobReport = {
        ...(result.report ?? { byType: {} }),
        pull: info,
        notes: [...(result.report?.notes ?? []), ...notes],
      };
      return {
        ...result,
        counts: { ...result.counts, files: stored.length, medicineSearches: info.medicineSearches },
        report,
      };
    }
  };
}
