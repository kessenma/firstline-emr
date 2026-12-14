// lib/fhir/remote/client.ts
// createFhirClient: the FhirClient (types.ts) for an OpenEMR server (or another SMART FHIR server).
//   - pull calls (export, per-patient search) use the pull client's token, send calls (read,
//     create, update) the send sign-in; each falls back to the other when only one is set up;
//   - a 401 drops the cached access token and retries once with a new one;
//   - creates answer with OpenEMR's own keys (V1): id = `uuid` (Encounter `euuid`), altId =
//     `pid` / `eid` / `id`; a FHIR resource body or a Location header works too;
//   - after a create or update the record is read back for `meta.lastUpdated` (V7). A failing
//     read-back gives `lastUpdated: null`, never an error: the write already happened, and an
//     error would make the caller write it again;
//   - bulk export ignores `_type` (V16), so none is sent; medicines come from searchByPatient.
// Error bodies stay in RemoteError.details.serverMessage; nothing here logs.

import type { Bundle, BundleEntry, FhirResource } from "../types";
import { pullTokenSource, sendTokenSource, type RefreshLock, type SharedSendTokens, type TokenSource } from "./auth";
import { discover, discoverSmart, toV1, usesSmartV1, type SmartEndpoints } from "./discovery";
import { errorFromResponse, parseRetryAfter } from "./errors";
import { createRemoteHttp, type RemoteHttp, type RemoteHttpConfig, type RemoteResponse, type RequestInit } from "./http";
import {
  PULL_SCOPES_V2,
  RemoteError,
  type CreateResult,
  type ExportJobHandle,
  type ExportPoll,
  type FhirClient,
  type PullCredentials,
  type SaveRefreshToken,
  type SendCredentials,
  type ServerCapabilities,
  type UpdateResult,
} from "./types";

export interface FhirClientConfig {
  /** FHIR base URL, e.g. https://emr.example.org/apis/default/fhir */
  baseUrl: string;
  /** The admin said the server is on the organization's private network (D12). */
  allowPrivate?: boolean;
  /** The organization's own certificate authority, trusted for this server only (Q54). */
  caCertificate?: string | null;
  /** The one server certificate trusted by fingerprint instead (Q35; pinnedCert.ts). */
  pinnedCertificateSha256?: string | null;
  pull?: PullCredentials | null;
  send?: SendCredentials | null;
  /** Required with `send`: persists each rotated refresh token before it is used (V6). */
  saveRefreshToken?: SaveRefreshToken;
  /** Refresh the send sign-in under the stored row's lock (Phase 6, AD5); see auth.ts. */
  sendRefreshLock?: RefreshLock;
  /** Send access tokens shared with other clients of the same sign-in in this process. */
  sharedSendTokens?: SharedSendTokens;
  /** Time-outs, name resolution and the local test server's certificate (http.ts). */
  http?: Omit<RemoteHttpConfig, "baseUrl" | "allowPrivate" | "caCertificate" | "pinnedCertificateSha256">;
  now?: () => Date;
}

export type Who = "pull" | "send";

export interface OpenEmrFhirClient extends FhirClient {
  readonly http: RemoteHttp;
  /** `GET /fhir/<type>?<params>` across all pages. */
  search(resourceType: string, params: Record<string, string>): Promise<Bundle>;
  /** Discovery (cached), with the token endpoint's auth methods for registration. */
  capabilities(): Promise<ServerCapabilities & { authMethods: string[] }>;
  /** SMART endpoints (cached). */
  smart(): Promise<SmartEndpoints>;
  /** Which sign-ins this client holds. */
  readonly has: { pull: boolean; send: boolean };
  /**
   * A request with a bearer token, for OpenEMR's own API (P3-G): same address checks, one retry
   * after a 401. Doesn't throw on an error status; use errorFromResponse for that.
   */
  authorizedRequest(who: Who, method: string, url: string | URL, init?: RequestInit): Promise<RemoteResponse>;
  /** A current access token (connection tests). */
  accessToken(who: Who): Promise<string>;
}

const RESOURCE_TYPE = /^[A-Z][A-Za-z]{1,63}$/;
const FHIR_ID = /^[A-Za-z0-9\-.]{1,64}$/;
const FHIR_ACCEPT = "application/fhir+json, application/json";
const MAX_SEARCH_PAGES = 200;

function checkType(type: unknown): string {
  if (typeof type !== "string" || !RESOURCE_TYPE.test(type)) {
    throw new RemoteError("validation", "Not a FHIR resource type");
  }
  return type;
}

function checkId(id: unknown): string {
  if (typeof id !== "string" || !FHIR_ID.test(id)) throw new RemoteError("validation", "Not a FHIR id");
  return id;
}

/** Seconds to wait between export polls when the server sends no Retry-After. */
export function exportBackoffSeconds(elapsedMs: number): number {
  if (elapsedMs < 30_000) return 2;
  if (elapsedMs < 120_000) return 5;
  if (elapsedMs < 600_000) return 15;
  return 30;
}

function asText(v: unknown): string | null {
  if (typeof v === "string" && v) return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
}

/** id / altId / lastUpdated from a create answer (OpenEMR keys, a FHIR resource, or Location). */
export function readCreateAnswer(
  type: string,
  json: unknown,
  location: string | null,
): { id: string | null; altId: string | null; lastUpdated: string | null } {
  const obj = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
  const data = obj.data && typeof obj.data === "object" && !Array.isArray(obj.data) ? (obj.data as Record<string, unknown>) : {};
  const src = { ...data, ...obj };
  if (src.resourceType === type && typeof src.id === "string") {
    const meta = src.meta as { lastUpdated?: string } | undefined;
    return { id: src.id, altId: null, lastUpdated: meta?.lastUpdated ?? null };
  }
  const fromLocation = location ? (/\/([A-Za-z0-9\-.]{1,64})(?:\/_history\/[^/]+)?\/?$/.exec(location)?.[1] ?? null) : null;
  // The row id goes with the uuid it came with: Encounter {eid, euuid, pid} → eid (pid there is
  // the patient's); Patient {pid, uuid} → pid; others {id, uuid} → id.
  const encounter = type === "Encounter" || (!asText(src.uuid) && !!asText(src.euuid));
  const id = (encounter ? asText(src.euuid) ?? asText(src.uuid) : asText(src.uuid) ?? asText(src.euuid)) ?? fromLocation;
  const rowId = asText(src.id);
  const altId = encounter
    ? asText(src.eid) ?? (rowId && rowId !== id ? rowId : null)
    : type === "Patient"
      ? asText(src.pid) ?? (rowId && rowId !== id ? rowId : null)
      : rowId && rowId !== id
        ? rowId
        : null;
  return { id, altId, lastUpdated: null };
}

/**
 * A bulk manifest's transactionTime as ISO text. OpenEMR 8.6.0 sends PHP's DateTime as JSON
 * (`{"date":"2026-12-13 10:10:56.000000","timezone_type":3,"timezone":"UTC"}`); others send text.
 */
export function transactionTimeOf(value: unknown): string | undefined {
  if (typeof value === "string" && value) return value;
  if (!value || typeof value !== "object") return undefined;
  const v = value as { date?: unknown; timezone?: unknown };
  const m = typeof v.date === "string" ? /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(v.date) : null;
  if (!m) return undefined;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  const tz = typeof v.timezone === "string" ? v.timezone : "UTC";
  const offset = /^[+-]\d{2}:?\d{2}$/.test(tz)
    ? (tz.startsWith("-") ? -1 : 1) * (Number(tz.slice(1, 3)) * 60 + Number(tz.slice(-2))) * 60_000
    : zoneOffsetMs(wall, tz);
  if (offset === null) return undefined;
  return new Date(wall - offset).toISOString();
}

/** Offset of a named time zone at (about) a wall-clock time, or null for an unknown zone. */
function zoneOffsetMs(wallAsUtc: number, zone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(wallAsUtc));
    const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second")) - wallAsUtc;
  } catch {
    return null;
  }
}

export function createFhirClient(cfg: FhirClientConfig): OpenEmrFhirClient {
  const now = cfg.now ?? (() => new Date());
  const http = createRemoteHttp({
    ...(cfg.http ?? {}),
    baseUrl: cfg.baseUrl,
    allowPrivate: cfg.allowPrivate,
    caCertificate: cfg.caCertificate,
    pinnedCertificateSha256: cfg.pinnedCertificateSha256,
  });

  let capsPromise: Promise<ServerCapabilities & { authMethods: string[] }> | null = null;
  let smartPromise: Promise<SmartEndpoints> | null = null;

  function capabilities() {
    capsPromise ??= discover(http).catch((e) => {
      capsPromise = null;
      throw e;
    });
    return capsPromise;
  }

  function smart(): Promise<SmartEndpoints> {
    smartPromise ??= (capsPromise ? capsPromise.then((c) => c as SmartEndpoints) : discoverSmart(http)).catch((e) => {
      smartPromise = null;
      throw e;
    });
    return smartPromise;
  }

  async function tokenUrl(): Promise<string> {
    const s = await smart();
    if (!s.tokenUrl) throw new RemoteError("version", "The server lists no token endpoint (SMART on FHIR is off?)");
    return s.tokenUrl;
  }

  let pullSource: TokenSource | null = null;
  let sendSource: TokenSource | null = null;

  async function source(who: Who): Promise<TokenSource> {
    if (who === "pull") {
      if (!cfg.pull) throw new RemoteError("auth", "Pulling isn't set up for this connection");
      if (!pullSource) {
        const s = await smart();
        const scopes = usesSmartV1(s.scopesSupported) ? toV1(PULL_SCOPES_V2) : [...PULL_SCOPES_V2];
        pullSource = pullTokenSource({ http, tokenUrl, credentials: cfg.pull, scopes, now });
      }
      return pullSource;
    }
    if (!cfg.send?.refreshToken) throw new RemoteError("auth", "Not signed in to OpenEMR for sending: sign in first");
    if (!cfg.saveRefreshToken) throw new Error("createFhirClient: saveRefreshToken is required with send credentials");
    sendSource ??= sendTokenSource({
      http,
      tokenUrl,
      credentials: cfg.send,
      saveRefreshToken: cfg.saveRefreshToken,
      lock: cfg.sendRefreshLock,
      shared: cfg.sharedSendTokens,
      now,
    });
    return sendSource;
  }

  const has = { pull: !!cfg.pull, send: !!cfg.send?.refreshToken };
  const pullOrSend: Who = has.pull ? "pull" : "send";
  const sendOrPull: Who = has.send ? "send" : "pull";

  async function authorizedRequest(who: Who, method: string, url: string | URL, init: RequestInit = {}) {
    const src = await source(who);
    const target = typeof url === "string" ? http.url(url) : http.url(url.toString());
    const go = async () =>
      http.request(method, target, {
        ...init,
        headers: { ...(init.headers ?? {}), Authorization: `Bearer ${await src.token()}` },
      });
    let res = await go();
    if (res.status === 401) {
      await res.text().catch(() => "");
      src.invalidate();
      res = await go();
    }
    return res;
  }

  /** JSON request that throws RemoteError on any non-2xx answer. */
  async function jsonCall(who: Who, method: string, path: string, what: string, body?: unknown) {
    const res = await authorizedRequest(who, method, http.url(path, what), {
      headers: {
        Accept: FHIR_ACCEPT,
        ...(body !== undefined ? { "Content-Type": "application/fhir+json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (res.status < 200 || res.status >= 300) throw errorFromResponse(what, res.status, res.headers, text, now());
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { res, json };
  }

  async function read<T extends FhirResource = FhirResource>(resourceType: string, id: string): Promise<T> {
    const type = checkType(resourceType);
    const { json } = await jsonCall(sendOrPull, "GET", `${type}/${encodeURIComponent(checkId(id))}`, `${type} read`);
    if (!json || typeof json !== "object" || (json as { resourceType?: string }).resourceType !== type) {
      throw new RemoteError("connection", `${type} read: the answer isn't a ${type}`);
    }
    return json as T;
  }

  async function lastUpdatedOf(type: string, id: string): Promise<string | null> {
    try {
      const r = await read(type, id);
      return r.meta?.lastUpdated ?? null;
    } catch {
      return null;
    }
  }

  async function create(resource: FhirResource): Promise<CreateResult> {
    const type = checkType(resource.resourceType);
    const { id: _ignored, ...body } = resource as FhirResource & { id?: string };
    const { res, json } = await jsonCall("send", "POST", type, `${type} create`, body);
    const answer = readCreateAnswer(type, json, res.headers.get("location"));
    if (!answer.id) {
      // Saved but unidentifiable: "version" so the caller doesn't retry and make a second copy.
      throw new RemoteError("version", `${type} create: the server saved it but gave no id`, { status: res.status });
    }
    const lastUpdated = (await lastUpdatedOf(type, answer.id)) ?? answer.lastUpdated;
    return { id: answer.id, altId: answer.altId, lastUpdated };
  }

  async function update(resource: FhirResource & { id: string }): Promise<UpdateResult> {
    const type = checkType(resource.resourceType);
    const id = checkId(resource.id);
    const { json } = await jsonCall("send", "PUT", `${type}/${encodeURIComponent(id)}`, `${type} update`, resource);
    const fromBody = (json as { meta?: { lastUpdated?: string } } | null)?.meta?.lastUpdated ?? null;
    return { id, lastUpdated: (await lastUpdatedOf(type, id)) ?? fromBody };
  }

  async function startExport(opts: { since?: string } = {}): Promise<ExportJobHandle> {
    const q = opts.since ? `?_since=${encodeURIComponent(opts.since)}` : "";
    const res = await authorizedRequest("pull", "GET", http.url(`$export${q}`, "export start"), {
      headers: { Accept: "application/fhir+json", Prefer: "respond-async" },
    });
    const text = await res.text();
    if (res.status < 200 || res.status >= 300) throw errorFromResponse("export start", res.status, res.headers, text, now());
    const loc = res.headers.get("content-location");
    if (res.status !== 202 || !loc) {
      throw new RemoteError("version", `export start: the server didn't start an asynchronous export (${res.status})`);
    }
    return { statusUrl: http.url(loc, "export status").toString(), startedAt: now().toISOString() };
  }

  async function pollExport(handle: ExportJobHandle): Promise<ExportPoll> {
    const res = await authorizedRequest("pull", "GET", http.url(handle.statusUrl, "export status"), {
      headers: { Accept: "application/json" },
    });
    const text = await res.text();
    if (res.status === 202) {
      const elapsed = now().getTime() - Date.parse(handle.startedAt);
      const hinted = parseRetryAfter(res.headers.get("retry-after"), now());
      const retryAfter = hinted !== undefined ? Math.min(Math.max(hinted, 1), 300) : exportBackoffSeconds(elapsed || 0);
      const progress = res.headers.get("x-progress") ?? undefined;
      return { state: "running", retryAfter, ...(progress ? { progress } : {}) };
    }
    if (res.status === 200) {
      let manifest: { output?: Array<{ type?: string; url?: string; count?: number }>; transactionTime?: unknown } | null = null;
      try {
        manifest = JSON.parse(text);
      } catch {
        manifest = null;
      }
      if (!manifest || !Array.isArray(manifest.output)) return { state: "failed", message: "export status: unreadable manifest" };
      const files = manifest.output
        .filter((o) => typeof o.url === "string" && typeof o.type === "string")
        .map((o) => ({
          type: o.type!,
          url: http.url(o.url!, "export file").toString(),
          ...(typeof o.count === "number" ? { count: o.count } : {}),
        }));
      const transactionTime = transactionTimeOf(manifest.transactionTime);
      return { state: "done", files, ...(transactionTime ? { transactionTime } : {}) };
    }
    const err = errorFromResponse("export status", res.status, res.headers, text, now());
    if (err.kind === "auth" || err.kind === "transient" || err.kind === "connection") throw err;
    return { state: "failed", message: err.message };
  }

  async function downloadExportFile(url: string): Promise<ReadableStream<Uint8Array>> {
    const res = await authorizedRequest("pull", "GET", http.url(url, "export file"), {
      headers: { Accept: "application/fhir+ndjson, application/ndjson, */*" },
    });
    if (res.status < 200 || res.status >= 300) {
      throw errorFromResponse("export file", res.status, res.headers, await res.text(), now());
    }
    return res.body;
  }

  /**
   * A document's file (`DocumentReference.content[].attachment.url`, OpenEMR's `/fhir/Binary/<id>`)
   * with the pull sign-in (`system/Binary.read`). OpenEMR answers the raw bytes with the file's
   * content type. The address must be on the connected server (http.url checks it), and reading
   * stops past `maxBytes` (`tooLarge`). Contents are never logged.
   */
  async function readBinary(url: string, maxBytes: number): Promise<{ contentType: string | null; bytes: Uint8Array; tooLarge: boolean }> {
    // The bulk export names the file relative to the server root (`/fhir/Binary/<id>`), unlike a
    // search (absolute). A relative one is read as `Binary/<id>` under the FHIR base.
    const relative = !/^[a-z][a-z0-9+.-]*:/i.test(url) ? /(?:^|\/)(Binary\/[A-Za-z0-9.-]{1,64})$/.exec(url) : null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url) && !relative) throw new RemoteError("validation", "document file: not a Binary address");
    const res = await authorizedRequest(pullOrSend, "GET", http.url(relative ? relative[1] : url, "document file"), {
      headers: { Accept: "text/plain, application/octet-stream;q=0.5, */*;q=0.1" },
    });
    if (res.status < 200 || res.status >= 300) {
      throw errorFromResponse("document file", res.status, res.headers, await res.text(), now());
    }
    const contentType = res.headers.get("content-type");
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { contentType, bytes: new Uint8Array(), tooLarge: true };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      bytes.set(c, at);
      at += c.byteLength;
    }
    return { contentType, bytes, tooLarge: false };
  }

  async function searchByPatient(resourceType: string, patientId: string): Promise<Bundle> {
    return search(resourceType, { patient: checkId(patientId) });
  }

  /** `GET /fhir/<type>?<params>`, following next links (P3-C finds a record after an interrupted create). */
  async function search(resourceType: string, params: Record<string, string>): Promise<Bundle> {
    const type = checkType(resourceType);
    const query = new URLSearchParams(params).toString();
    let next: string | null = query ? `${type}?${query}` : type;
    const entries: BundleEntry[] = [];
    let pages = 0;
    while (next) {
      if (pages++ >= MAX_SEARCH_PAGES) {
        throw new RemoteError("validation", `${type} search: more than ${MAX_SEARCH_PAGES} pages`);
      }
      const { json } = await jsonCall(pullOrSend, "GET", next, `${type} search`);
      const bundle = json as Bundle | null;
      if (!bundle || bundle.resourceType !== "Bundle") {
        throw new RemoteError("connection", `${type} search: the answer isn't a Bundle`);
      }
      for (const e of bundle.entry ?? []) {
        if (e.resource?.resourceType === type && (!e.search?.mode || e.search.mode === "match")) entries.push(e);
      }
      next = bundle.link?.find((l) => l.relation === "next")?.url ?? null;
    }
    return { resourceType: "Bundle", type: "searchset", total: entries.length, entry: entries };
  }

  return {
    http,
    has,
    smart,
    capabilities,
    startExport,
    pollExport,
    downloadExportFile,
    readBinary,
    searchByPatient,
    search,
    read,
    create,
    update,
    authorizedRequest,
    async accessToken(who: Who) {
      return (await source(who)).token();
    },
  };
}
