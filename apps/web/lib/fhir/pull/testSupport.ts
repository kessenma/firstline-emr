// lib/fhir/pull/testSupport.ts
// For the pull tests and the smoke script's dry run only (never imported by app code): an
// in-memory OpenEMR bulk export (FakeExportServer), an in-memory PullStore, a made-up connection
// row and a small stepping loop that saves results the way the runner does.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { FhirConnection, FhirJob } from "@/db/schema/dataExchange";
import type { StepContext, StepFunction } from "../jobs/types";
import { derivedUuid } from "../ids";
import type { Bundle, FhirResource } from "../types";
import { RemoteError, type ExportJobHandle, type ExportPoll } from "../remote/types";
import type { PullClient, PullJobOptions, PullStore } from "./types";

export const FAKE_BASE = "https://openemr.test.example/apis/default/fhir";

/** Lines of an NDJSON fixture folder, by resource type (manifest and README left out). */
export function fixtureNdjson(folder: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const name of readdirSync(folder)) {
    if (!name.endsWith(".ndjson")) continue;
    out[name.replace(/\.ndjson$/, "")] = readFileSync(join(folder, name), "utf8")
      .split("\n")
      .filter((l) => l.trim());
  }
  return out;
}

/** Two made-up medicines for a patient, with stable ids. */
export function madeUpMedicines(patientId: string, lastUpdated: string): FhirResource[] {
  return ["Paracetamol 500 mg tablet", "Amoxicillin 250 mg capsule"].map((text, i) => ({
    resourceType: "MedicationRequest",
    id: derivedUuid(`fake-med:${patientId}:${i}`),
    meta: { lastUpdated },
    status: "active",
    intent: "plan",
    subject: { reference: `Patient/${patientId}` },
    medicationCodeableConcept: { text },
    dosageInstruction: [{ text: "1 tablet twice a day" }],
  })) as FhirResource[];
}

export interface FakeExportOptions {
  clock: () => Date;
  /** Advances the clock (each OpenEMR call costs time in tests). */
  advance?: (ms: number) => void;
  files: Record<string, string[]>;
  /** Medicines per OpenEMR patient id (searched with MedicationRequest?patient=). */
  medicines?: Record<string, FhirResource[]>;
}

/** An OpenEMR-like bulk export in memory: start, poll (running N times), download, search. */
export class FakeExportServer implements PullClient {
  pollsUntilDone = 0;
  retryAfter = 2;
  failExport: string | null = null;
  /** Throw these from the next pollExport calls, in order. */
  pollErrors: RemoteError[] = [];
  /** Throw these from the next searchByPatient calls, in order. */
  searchErrors: RemoteError[] = [];
  /** Milliseconds each call takes on the test clock. */
  callMs = 0;
  readonly starts: Array<{ since?: string }> = [];
  readonly pollTimes: number[] = [];
  readonly downloads: string[] = [];
  readonly searches: string[] = [];
  private polls = 0;
  private transactionTime: string | null = null;

  constructor(private readonly o: FakeExportOptions) {}

  private tick() {
    if (this.callMs && this.o.advance) this.o.advance(this.callMs);
  }

  /** Lines whose meta.lastUpdated is at or after `since` (OpenEMR honours `_since`). */
  private linesFor(type: string, since?: string): string[] {
    const lines = this.o.files[type] ?? [];
    if (!since) return lines;
    const s = Date.parse(since);
    return lines.filter((l) => {
      const lu = (JSON.parse(l) as { meta?: { lastUpdated?: string } }).meta?.lastUpdated;
      return !lu || Date.parse(lu) >= s;
    });
  }

  private since: string | undefined;

  async startExport(opts: { since?: string } = {}): Promise<ExportJobHandle> {
    this.tick();
    this.starts.push(opts);
    this.since = opts.since;
    this.polls = 0;
    this.transactionTime = this.o.clock().toISOString();
    return { statusUrl: `${FAKE_BASE}/$bulkdata-status?job=${this.starts.length}`, startedAt: this.o.clock().toISOString() };
  }

  async pollExport(_handle: ExportJobHandle): Promise<ExportPoll> {
    this.tick();
    this.pollTimes.push(this.o.clock().getTime());
    const err = this.pollErrors.shift();
    if (err) throw err;
    if (this.polls++ < this.pollsUntilDone) return { state: "running", retryAfter: this.retryAfter };
    if (this.failExport) return { state: "failed", message: this.failExport };
    const types = [...new Set([...Object.keys(this.o.files), "MedicationRequest", "Group"])].sort();
    return {
      state: "done",
      files: types.map((type) => ({ type, url: `${FAKE_BASE}/Binary/${type}-${this.starts.length}` })),
      transactionTime: this.transactionTime ?? undefined,
    };
  }

  async downloadExportFile(url: string): Promise<ReadableStream<Uint8Array>> {
    this.tick();
    this.downloads.push(url);
    const type = /\/Binary\/([A-Za-z]+)-\d+$/.exec(url)?.[1] ?? "";
    const text = this.linesFor(type, this.since).map((l) => l + "\n").join("");
    const bytes = new TextEncoder().encode(text);
    // Two chunks, split mid-line, to exercise the line reader.
    const cut = Math.floor(bytes.length / 2);
    return new ReadableStream<Uint8Array>({
      start(c) {
        if (bytes.length) {
          c.enqueue(bytes.subarray(0, cut));
          c.enqueue(bytes.subarray(cut));
        }
        c.close();
      },
    });
  }

  async searchByPatient(resourceType: string, patientId: string): Promise<Bundle> {
    this.tick();
    this.searches.push(patientId);
    const err = this.searchErrors.shift();
    if (err) throw err;
    const found = resourceType === "MedicationRequest" ? (this.o.medicines?.[patientId] ?? []) : [];
    return {
      resourceType: "Bundle",
      type: "searchset",
      total: found.length,
      entry: found.map((resource) => ({ resource, search: { mode: "match" } })),
    } as Bundle;
  }
}

/** A connection row with made-up values (no real keys: the fake client never decrypts). */
export function fakeConnection(over: Partial<FhirConnection> = {}): FhirConnection {
  const at = new Date("2026-12-01T00:00:00Z");
  return {
    id: "00000000-0000-4000-8000-0000000000c1",
    singleton: true,
    baseUrl: `${FAKE_BASE}/`,
    privateNetwork: false,
    caCertificate: null,
    pinnedCertificateSha256: null,
    pinnedCertificateExpiresAt: null,
    serverSoftware: "OpenEMR",
    serverVersion: "8.6.0",
    fhirVersion: "4.0.1",
    capabilities: {},
    pullClientId: "fake-pull-client",
    pullKeyId: "fake-key",
    pullPrivateKeyEnc: "not-a-real-key",
    pullPublicJwk: null,
    sendClientId: null,
    sendClientSecretEnc: null,
    refreshTokenEnc: null,
    refreshTokenExpiresAt: null,
    grantedScopes: null,
    sendSignedInAs: null,
    documentCategory: "medical_record",
    lastPullAt: null,
    lastSendAt: null,
    lastOkAt: null,
    lastError: null,
    createdById: null,
    createdAt: at,
    updatedAt: at,
    ...over,
  };
}

export interface MemoryPullStore extends PullStore {
  conn: FhirConnection | null;
  options: Record<string, Partial<PullJobOptions>>;
  known: string[];
  /** External ids (any type) this store says Firstline already links (linkedIds). */
  linked: string[];
  pulled: Array<{ transactionTime: string | null }>;
  errors: string[];
}

export function memoryPullStore(conn: FhirConnection | null = fakeConnection()): MemoryPullStore {
  const s: MemoryPullStore = {
    conn,
    options: {},
    known: [],
    linked: [],
    pulled: [],
    errors: [],
    async connection() {
      return s.conn;
    },
    async mergeOptions(jobId, patch) {
      s.options[jobId] = { ...(s.options[jobId] ?? {}), ...patch };
    },
    async knownPatientIds() {
      return [...s.known];
    },
    async linkedIds(_system, _type, ids) {
      return new Set(ids.filter((id) => s.linked.includes(id)));
    },
    async markPulled(_id, transactionTime) {
      s.pulled.push({ transactionTime });
      if (s.conn && transactionTime) s.conn = { ...s.conn, lastPullAt: new Date(transactionTime) };
    },
    async setConnectionError(_id, message) {
      s.errors.push(message);
    },
  };
  return s;
}

/** A pull job row as createPullJob makes it. */
export function fakePullJob(over: Partial<FhirJob> & { options?: Partial<PullJobOptions> } = {}): FhirJob {
  const id = over.id ?? "00000000-0000-4000-8000-0000000000a1";
  const conn = fakeConnection();
  const { options, ...rest } = over;
  return {
    id,
    kind: "pull",
    status: "running",
    cursor: null,
    counts: null,
    report: null,
    options: {
      since: null,
      connectionId: conn.id,
      sourceSystem: FAKE_BASE,
      missionId: null,
      ...(options ?? {}),
    } as Record<string, unknown>,
    fileKey: `test/data-exchange/uploads/${id}/pull`,
    fileName: null,
    fileSize: null,
    connectionId: conn.id,
    apiClientId: null,
    cliKeyId: null,
    adminNoticeAt: null,
    createdById: null,
    error: null,
    steps: 0,
    lockedUntil: null,
    startedAt: null,
    finishedAt: null,
    createdAt: new Date("2026-12-13T09:00:00Z"),
    updatedAt: new Date("2026-12-13T09:00:00Z"),
    ...rest,
  };
}

/**
 * Steps a job like the runner (saves cursor, counts, report, status) until it leaves
 * queued/running or `max` steps ran. Returns the job and how many steps it took.
 */
export async function stepUntilParked(
  step: StepFunction,
  job: FhirJob,
  ctx: StepContext,
  max = 200,
): Promise<{ job: FhirJob; steps: number }> {
  let current = job;
  for (let n = 1; n <= max; n++) {
    const r = await step(current, ctx);
    const status = r.nextStatus ?? (r.done ? "done" : current.status);
    current = {
      ...current,
      cursor: r.cursor,
      counts: r.counts,
      report: (r.report as unknown as Record<string, unknown>) ?? current.report,
      error: r.error ?? null,
      status,
      steps: current.steps + 1,
    };
    if (status !== "running" && status !== "queued") return { job: current, steps: n };
  }
  return { job: current, steps: max };
}
