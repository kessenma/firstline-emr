// app/api/admin/data-exchange/connection/_lib/service.ts
// What the OpenEMR connection routes do (shapes in lib/fhir/remote/api.ts). The remote steps come
// from lib/fhir/remote/connection.ts (prepareConnection, startSignIn, completeSignIn,
// getConnectedClient), which return values; the writes and the D19 log rows happen here.

import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { dataExchangeLog, fhirConnections, type FhirConnection } from "@/db/schema/dataExchange";
import { verifySessionFromRequest } from "@/lib/dal";
import { JobApiError } from "@/lib/fhir/jobs/confirm";
import { actorFor } from "@/lib/fhir/jobs/service";
import type {
  CertificateCheckRequest,
  CertificateCheckResponse,
  ConnectionResponse,
  ConnectRequest,
  ReadinessResponse,
  TestResponse,
  UpdateConnectionRequest,
} from "@/lib/fhir/remote/api";
import {
  completeSignIn,
  getConnectedClient,
  loadConnection,
  prepareConnection,
  startSignIn,
} from "@/lib/fhir/remote/connection";
import { checkCaCertificate } from "@/lib/fhir/remote/caCert";
import { createFhirClient } from "@/lib/fhir/remote/client";
import { sendSupport } from "@/lib/fhir/remote/discovery";
import { fetchOpenEmrVersion } from "@/lib/fhir/remote/openemrInfo";
import { checkServerCertificate, PIN_MESSAGES } from "@/lib/fhir/remote/pinnedCert";
import { RemoteError } from "@/lib/fhir/remote/types";
import { checkServerUrl } from "@/lib/fhir/remote/urlRules";
import { decryptSecret, isConfigured, secretHint } from "@/lib/fhir/secrets";
import { connectionSystem } from "@/lib/fhir/send/step";
import { createSendJob, parseSelection, readinessFor } from "@/lib/fhir/send";
import type { JobView } from "@/lib/fhir/jobs/api";
import { makeGuard, type GuardActor, type LogEntry } from "./guard";
import {
  callbackUrl,
  checkDocumentCategory,
  checkTrustChoice,
  explainFailure,
  failedTest,
  normalizeOpenEmrAddress,
  OPENEMR_SETTINGS,
  parsePinChoice,
  publicBaseUrl,
  pullOkMessage,
  sendOkMessage,
  toConnectionView,
  withClientsPath,
  type ConnectionCounts,
} from "./rules";

// ── Guard and log ──

export async function logConnection(actor: GuardActor | null, entry: LogEntry): Promise<void> {
  try {
    await db.insert(dataExchangeLog).values({
      action: entry.action,
      outcome: entry.outcome,
      userId: actor?.userId ?? null,
      userName: actor?.name ?? null,
      connectionId: entry.connectionId ?? null,
      jobId: entry.jobId ?? null,
      counts: entry.counts ?? null,
      detail: entry.detail ?? null,
    });
  } catch {
    console.error(`[openemr-connection] could not write the exchange log for ${entry.action}`);
  }
}

export const guard = makeGuard({
  verify: async (request) => {
    const s = await verifySessionFromRequest(request);
    return s ? { userId: s.userId, isAdmin: !!s.isAdmin } : null;
  },
  configured: isConfigured,
  actor: actorFor,
  log: logConnection,
});

// ── View ──

export type ConnectionResult = ConnectionResponse & {
  /** Plain words from the checks (what to enable, what won't work). */
  notes: string[];
  /** The address OpenEMR sends the admin back to after signing in (registered at connect). */
  callbackUrl: string | null;
};

async function countsFor(row: FhirConnection): Promise<ConnectionCounts> {
  const system = connectionSystem(row);
  const result = await db.execute(sql`
    SELECT
      count(*) FILTER (WHERE e.resource_type = 'Patient')::int AS patients,
      count(*) FILTER (WHERE e.resource_type = 'DocumentReference' AND n.id IS NOT NULL)::int AS notes,
      count(*) FILTER (WHERE e.resource_type NOT IN ('Patient', 'DocumentReference') AND li.id IS NOT NULL)::int AS list_items,
      count(*) FILTER (WHERE e.resource_type = 'MedicationRequest' AND li.id IS NULL)::int AS orders
    FROM external_identifiers e
    LEFT JOIN patient_list_items li ON li.id = e.local_id
    -- Firstline summary documents (Q17) are DocumentReference links too, keyed by a derived id.
    LEFT JOIN notes n ON n.id = e.local_id
    WHERE e.system = ${system} AND e.external_id NOT LIKE 'pending:%'
  `);
  const r = (result.rows?.[0] ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
  return { patients: n(r.patients), listItems: n(r.list_items), notes: n(r.notes), orders: n(r.orders) };
}

function tokenHintOf(row: FhirConnection): string | null {
  if (!row.refreshTokenEnc) return null;
  try {
    return secretHint(decryptSecret(row.refreshTokenEnc));
  } catch {
    return null;
  }
}

/** What the screen can't do yet with this server, in plain words. */
export function standingNotes(row: FhirConnection): string[] {
  const support = sendSupport({
    software: row.serverSoftware,
    version: row.serverVersion,
    resources: row.capabilities ?? {},
  });
  return !support.ok && support.reason ? [support.reason] : [];
}

export async function connectionResult(row: FhirConnection | null, notes?: string[]): Promise<ConnectionResult> {
  const base = publicBaseUrl({ PUBLIC_URL: process.env.PUBLIC_URL, NEXTAUTH_URL: process.env.NEXTAUTH_URL });
  const cb = base ? callbackUrl(base) : null;
  if (!row) return { connection: null, configured: true, notes: [], callbackUrl: cb };
  return {
    connection: toConnectionView(row, { counts: await countsFor(row), tokenHint: tokenHintOf(row) }),
    configured: true,
    notes: notes ?? standingNotes(row),
    callbackUrl: cb,
  };
}

async function mustLoad(): Promise<FhirConnection> {
  const row = await loadConnection();
  if (!row) throw new JobApiError(404, "No OpenEMR server is connected");
  return row;
}

async function saveRow(id: string, patch: Partial<FhirConnection>): Promise<FhirConnection> {
  const [row] = await db.update(fhirConnections).set(patch).where(eq(fhirConnections.id, id)).returning();
  if (!row) throw new JobApiError(409, "The connection was removed meanwhile; reload the page");
  return row;
}

export function requireBaseUrl(): string {
  const base = publicBaseUrl({ PUBLIC_URL: process.env.PUBLIC_URL, NEXTAUTH_URL: process.env.NEXTAUTH_URL });
  if (!base) throw new JobApiError(400, "This server's own address isn't set (NEXTAUTH_URL), so OpenEMR can't send you back");
  return base;
}

// ── Step 1: connect ──

export async function connect(actor: GuardActor, body: unknown): Promise<ConnectionResult> {
  const req = (body && typeof body === "object" ? body : {}) as Partial<ConnectRequest>;
  if (typeof req.baseUrl !== "string" || !req.baseUrl.trim()) throw new JobApiError(400, "Enter the OpenEMR address");
  if (req.privateNetwork !== undefined && typeof req.privateNetwork !== "boolean") {
    throw new JobApiError(400, "privateNetwork must be true or false");
  }
  // "This server uses our own certificate authority" (Q54): checked before anything is fetched.
  let caCertificate: string | null = null;
  if (req.caCertificate !== undefined && req.caCertificate !== null) {
    const ca = checkCaCertificate(req.caCertificate);
    if (!ca.ok) throw new JobApiError(400, ca.error);
    caCertificate = ca.pem;
  }
  // "Trust this server's certificate" (Q35): the fingerprint the admin confirmed.
  const pinChoice = parsePinChoice(req.pinnedCertificate);
  if (!pinChoice.ok) throw new JobApiError(400, pinChoice.error);
  const both = checkTrustChoice({ caCertificate, pinnedSha256: pinChoice.value });
  if (both) throw new JobApiError(400, both);
  const baseUrl = normalizeOpenEmrAddress(req.baseUrl);
  const checked = checkServerUrl(baseUrl, { allowPrivate: !!req.privateNetwork, nodeEnv: process.env.NODE_ENV });
  if (!checked.ok) throw new JobApiError(400, checked.message);
  if (await loadConnection()) throw new JobApiError(409, "A server is already connected. Disconnect it first.");
  const pinnedCertificate = pinChoice.value
    ? await confirmPinnedCertificate(baseUrl, !!req.privateNetwork, pinChoice.value)
    : null;

  const prepared = await prepareConnection({
    baseUrl,
    privateNetwork: !!req.privateNetwork,
    caCertificate,
    pinnedCertificate,
    redirectUri: callbackUrl(requireBaseUrl()),
  });
  let row: FhirConnection;
  try {
    [row] = await db
      .insert(fhirConnections)
      .values({ ...prepared.values, createdById: actor.userId, lastOkAt: new Date() })
      .returning();
  } catch (err) {
    // The one-row index: someone else connected meanwhile.
    if ((err as { code?: string })?.code === "23505" || (err as { cause?: { code?: string } })?.cause?.code === "23505") {
      throw new JobApiError(409, "A server is already connected. Disconnect it first.");
    }
    throw err;
  }
  await logConnection(actor, {
    action: "connect",
    outcome: "succeeded",
    connectionId: row.id,
    detail: [
      row.serverVersion ? `version ${row.serverVersion}` : null,
      caCertificate ? "own certificate authority" : null,
      pinnedCertificate ? "trusted server certificate" : null,
    ]
      .filter(Boolean)
      .join(", ")
      .slice(0, 64) || null,
  });
  return connectionResult(row, prepared.notes.map(withClientsPath));
}

// ── "Trust this server's certificate" (Q35) ──

/**
 * Fetches the server's certificate again and returns what to store when it is still the one the
 * admin confirmed and usable as it is; otherwise 409 (it changed) or 400 (wrong name, dates).
 */
async function confirmPinnedCertificate(
  baseUrl: string,
  privateNetwork: boolean,
  fingerprint: string,
): Promise<{ sha256: string; expiresAt: Date }> {
  const facts = await checkServerCertificate({ baseUrl, allowPrivate: privateNetwork });
  if (facts.fingerprint256 !== fingerprint) throw new JobApiError(409, PIN_MESSAGES.changedSinceCheck);
  if (facts.problem) throw new JobApiError(400, facts.problem);
  return { sha256: facts.fingerprint256, expiresAt: new Date(facts.validTo) };
}

/**
 * "Check certificate": the certificate the address presents (a TLS handshake only; no request is
 * sent). A typed address before connecting, else the connected server. Logged with the
 * fingerprint only.
 */
export async function checkCertificate(actor: GuardActor, body: unknown): Promise<CertificateCheckResponse> {
  const req = (body && typeof body === "object" ? body : {}) as CertificateCheckRequest;
  if (req.privateNetwork !== undefined && typeof req.privateNetwork !== "boolean") {
    throw new JobApiError(400, "privateNetwork must be true or false");
  }
  let baseUrl: string;
  let privateNetwork: boolean;
  let connectionId: string | null = null;
  if (typeof req.baseUrl === "string" && req.baseUrl.trim()) {
    baseUrl = normalizeOpenEmrAddress(req.baseUrl);
    privateNetwork = !!req.privateNetwork;
  } else {
    const row = await loadConnection();
    if (!row) throw new JobApiError(400, "Enter the OpenEMR address");
    baseUrl = row.baseUrl;
    privateNetwork = row.privateNetwork;
    connectionId = row.id;
  }
  const checked = checkServerUrl(baseUrl, { allowPrivate: privateNetwork, nodeEnv: process.env.NODE_ENV });
  if (!checked.ok) throw new JobApiError(400, checked.message);
  if (checked.url.protocol !== "https:") throw new JobApiError(400, PIN_MESSAGES.httpsOnly);
  const facts = await checkServerCertificate({ baseUrl, allowPrivate: privateNetwork });
  await logConnection(actor, {
    action: "certificate_check",
    outcome: "succeeded",
    connectionId,
    detail: `SHA-256 ${facts.fingerprint256}`,
  });
  return facts;
}

/**
 * Trust the confirmed certificate, or stop trusting it (null). Saved, logged (fingerprint only),
 * then the server is tried and a note says whether Firstline reaches it.
 */
async function updatePinnedCertificate(actor: GuardActor, row: FhirConnection, value: unknown): Promise<ConnectionResult> {
  const choice = parsePinChoice(value);
  if (!choice.ok) throw new JobApiError(400, choice.error);
  const both = checkTrustChoice({ caCertificate: row.caCertificate, pinnedSha256: choice.value });
  if (both) throw new JobApiError(409, both);
  const pin = choice.value ? await confirmPinnedCertificate(row.baseUrl, row.privateNetwork, choice.value) : null;
  const saved = await saveRow(row.id, {
    pinnedCertificateSha256: pin?.sha256 ?? null,
    pinnedCertificateExpiresAt: pin?.expiresAt ?? null,
    updatedAt: new Date(),
  });
  await logConnection(actor, {
    action: "connection_update",
    outcome: "succeeded",
    connectionId: row.id,
    detail: pin ? `trusted server certificate SHA-256 ${pin.sha256}` : "trusted server certificate removed",
  });
  let note: string;
  let reached = saved;
  try {
    const client = createFhirClient({
      baseUrl: saved.baseUrl,
      allowPrivate: saved.privateNetwork,
      caCertificate: saved.caCertificate,
      pinnedCertificateSha256: saved.pinnedCertificateSha256,
    });
    await client.capabilities();
    note = pin ? "Saved. Firstline reached OpenEMR with this certificate." : "Removed. Firstline still reaches OpenEMR without it.";
    // A refusal from before (e.g. "the certificate changed") no longer holds.
    reached = await saveRow(row.id, { lastOkAt: new Date(), lastError: null });
  } catch (err) {
    note = pin
      ? `Saved, but Firstline couldn't reach OpenEMR with it: ${explainFailure(err, "connect").message}`
      : `Removed, but Firstline can't reach OpenEMR without it: ${explainFailure(err, "connect").message}`;
  }
  return connectionResult(reached, [...standingNotes(reached), note]);
}

// ── Steps 2 and 3: test ──

export async function testConnection(actor: GuardActor, body: unknown): Promise<TestResponse> {
  const what = body && typeof body === "object" ? (body as { what?: unknown }).what : undefined;
  if (what !== "pull" && what !== "send") throw new JobApiError(400, 'Say what to test: "pull" or "send"');
  const row = await mustLoad();
  let result: TestResponse;
  let patch: Partial<FhirConnection> = {};
  try {
    const { client } = await getConnectedClient();
    if (what === "pull") {
      const res = await client.authorizedRequest("pull", "GET", client.http.url("Patient?_count=1", "patient search"), {
        headers: { Accept: "application/fhir+json" },
      });
      await res.text().catch(() => "");
      if (res.status === 401 || res.status === 403) {
        result = failedTest(new RemoteError("auth", `pull test ${res.status}`, { status: res.status }), "pull");
      } else if (res.status < 200 || res.status >= 300) {
        result = { ok: false, message: `OpenEMR answered the patient search with an error (${res.status}).` };
      } else {
        result = { ok: true, message: pullOkMessage() };
      }
    } else {
      const token = await client.accessToken("send");
      const version = await fetchOpenEmrVersion(client.http, token).catch(() => null);
      if (version && version !== row.serverVersion) patch.serverVersion = version;
      const res = await client.authorizedRequest("send", "GET", client.http.url("Patient?_count=1", "patient search"), {
        headers: { Accept: "application/fhir+json" },
      });
      await res.text().catch(() => "");
      if (res.status < 200 || res.status >= 300) {
        result = { ok: false, message: `Signed in, but OpenEMR refused a patient search (${res.status}). Sign in again and allow every permission asked for.` };
      } else if (!version) {
        result = {
          ok: false,
          message: "Signed in and FHIR works, but OpenEMR's own API didn't answer. Notes and surgeries go through it.",
          fix: OPENEMR_SETTINGS.restApi,
        };
      } else {
        const fresh = await loadConnection();
        result = { ok: true, message: sendOkMessage({ signedInAs: fresh?.sendSignedInAs ?? row.sendSignedInAs, version }) };
      }
    }
  } catch (err) {
    result = failedTest(err, what);
  }
  const now = new Date();
  patch = result.ok ? { ...patch, lastOkAt: now, lastError: null } : { ...patch, lastError: result.message.slice(0, 300) };
  await saveRow(row.id, { ...patch, updatedAt: now }).catch(() => null);
  await logConnection(actor, {
    action: "connection_test",
    outcome: result.ok ? "succeeded" : "failed",
    connectionId: row.id,
    detail: what,
  });
  return result;
}

// ── Step 3: sign in ──

export async function beginSignIn(actor: GuardActor): Promise<{ url: string; state: string; verifier: string; connectionId: string }> {
  const row = await mustLoad();
  const signIn = await startSignIn(row, callbackUrl(requireBaseUrl()));
  await logConnection(actor, { action: "sign_in", outcome: "started", connectionId: row.id });
  return { ...signIn, connectionId: row.id };
}

export async function finishSignIn(
  actor: GuardActor,
  input: { code: string; verifier: string },
): Promise<void> {
  const row = await mustLoad();
  const patch = await completeSignIn(row, { ...input, redirectUri: callbackUrl(requireBaseUrl()) });
  await saveRow(row.id, patch as Partial<FhirConnection>);
  await logConnection(actor, { action: "sign_in", outcome: "succeeded", connectionId: row.id });
}

// ── Setting ──

export async function updateConnection(actor: GuardActor, body: unknown): Promise<ConnectionResult> {
  const req = (body && typeof body === "object" ? body : {}) as UpdateConnectionRequest;
  const row = await mustLoad();
  if (req.pinnedCertificate !== undefined) return updatePinnedCertificate(actor, row, req.pinnedCertificate);
  if (req.caCertificate !== undefined) return updateCaCertificate(actor, row, req.caCertificate);
  if (req.documentCategory === undefined) return connectionResult(row);
  const checked = checkDocumentCategory(req.documentCategory);
  if (!checked.ok) throw new JobApiError(400, checked.error);
  // OpenEMR answers a missing category and an empty one alike (404, no body), so a listing can't
  // tell them apart (P3-G, V13). The name is normalised here; the first send that files a note
  // finds out whether the category exists and marks that run's notes "not sent" if it doesn't.
  const saved = await saveRow(row.id, { documentCategory: checked.value, updatedAt: new Date() });
  await logConnection(actor, {
    action: "connection_update",
    outcome: "succeeded",
    connectionId: row.id,
    detail: "document category",
  });
  return connectionResult(saved, [
    ...standingNotes(saved),
    `Saved as "${checked.value}". OpenEMR can't confirm a category before a note is filed, so the next send checks it and says so if it doesn't exist.`,
  ]);
}

/**
 * Set or remove the organization's own certificate authority (Q54). Saved, logged, then the
 * server is tried with it (metadata), and a note says whether Firstline now reaches it.
 */
async function updateCaCertificate(actor: GuardActor, row: FhirConnection, value: unknown): Promise<ConnectionResult> {
  let pem: string | null = null;
  if (value !== null) {
    const ca = checkCaCertificate(value);
    if (!ca.ok) throw new JobApiError(400, ca.error);
    pem = ca.pem;
  }
  const both = checkTrustChoice({ caCertificate: pem, pinnedSha256: row.pinnedCertificateSha256 });
  if (both) throw new JobApiError(409, both);
  const saved = await saveRow(row.id, { caCertificate: pem, updatedAt: new Date() });
  await logConnection(actor, {
    action: "connection_update",
    outcome: "succeeded",
    connectionId: row.id,
    detail: pem ? "certificate authority set" : "certificate authority removed",
  });
  let note: string;
  try {
    const client = createFhirClient({
      baseUrl: saved.baseUrl,
      allowPrivate: saved.privateNetwork,
      caCertificate: saved.caCertificate,
      pinnedCertificateSha256: saved.pinnedCertificateSha256,
    });
    await client.capabilities();
    note = pem
      ? "Saved. Firstline reached OpenEMR with this certificate authority."
      : "Removed. Firstline reached OpenEMR with the public certificate authorities alone.";
  } catch (err) {
    note = pem
      ? `Saved, but Firstline couldn't reach OpenEMR with it: ${explainFailure(err, "connect").message}`
      : `Removed, but Firstline can't reach OpenEMR without it: ${explainFailure(err, "connect").message}`;
  }
  return connectionResult(saved, [...standingNotes(saved), note]);
}

// ── Disconnect ──

export async function disconnect(actor: GuardActor): Promise<void> {
  const row = await mustLoad();
  // The row holds every key and token; removing it forgets them. external_identifiers are keyed
  // by the server's address, not this row, so links to records already sent or pulled stay.
  await db.delete(fhirConnections).where(eq(fhirConnections.id, row.id));
  await logConnection(actor, { action: "disconnect", outcome: "succeeded", connectionId: row.id });
}

// ── Send ──

export async function readiness(actor: GuardActor, body: unknown): Promise<ReadinessResponse> {
  const selection = parseSelection(body);
  const result = await readinessFor(selection);
  const row = await loadConnection();
  await logConnection(actor, {
    action: "send_readiness",
    outcome: "succeeded",
    connectionId: row?.id ?? null,
    counts: { patients: result.rows.length, ready: result.rows.filter((r) => r.ready).length },
    detail: "missionId" in selection ? "mission" : "picked",
  });
  return result;
}

export async function startSend(actor: GuardActor, body: unknown): Promise<JobView> {
  const row = await mustLoad();
  if (!row.refreshTokenEnc) throw new JobApiError(409, "Sign in to OpenEMR first (step 3)");
  // createSendJob checks the body and writes the "send started" log row.
  return createSendJob(actor, (body ?? {}) as Parameters<typeof createSendJob>[1]);
}
