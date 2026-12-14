// lib/fhir/remote/connection.ts
// The stored connection (fhir_connections, one row) → a ready client.
//   getConnectedClient(): loads the row, decrypts the pull key and the send sign-in, and gives a
//     client whose rotated refresh tokens are written back encrypted before use (V6).
//   getOpenEmrHttp(): the same client plus OpenEMR's own API address, for openemrApi.ts (P3-G).
//   prepareConnection() / startSignIn() / completeSignIn(): the connect screen's steps (P3-D);
//     they return the values to store and leave the write (and the D19 log row) to the route.
// Secrets never leave this file decrypted except inside the client.

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { fhirConnections, type FhirConnection, type NewFhirConnection } from "@/db/schema/dataExchange";
import { decryptSecret, encryptSecret, isConfigured, SecretsNotConfiguredError } from "../secrets";
import { buildAuthorizeUrl, createPkce, createState, exchangeCode, type RefreshLock, type SharedSendTokens } from "./auth";
import { createFhirClient, type OpenEmrFhirClient } from "./client";
import { sendSupport, toV1, usesSmartV1 } from "./discovery";
import type { RemoteHttpConfig, RemoteResponse, RequestInit } from "./http";
import { generatePullKeyPair } from "./keys";
import { fetchOpenEmrVersion, openEmrApiBase } from "./openemrInfo";
import { registerPullClient, registerSendClient } from "./register";
import { RemoteError, SEND_SCOPES_V2, type ServerCapabilities } from "./types";

type HttpDeps = Omit<RemoteHttpConfig, "baseUrl" | "allowPrivate" | "caCertificate" | "pinnedCertificateSha256">;
export type ConnectionPatch = Partial<NewFhirConnection>;

/** OpenEMR menu path for enabling the registered clients (shown on the connect screen). */
export const OPENEMR_CLIENTS_PATH = "Admin → System → API Clients";

/** Builds the client from a row. `saveRow` persists a patch of the same row (DB in production). */
export function clientFromConnection(
  row: FhirConnection,
  opts: {
    saveRow: (patch: ConnectionPatch) => Promise<void>;
    http?: HttpDeps;
    key?: Buffer;
    now?: () => Date;
    /** Refresh under the stored row's lock (AD5; `dbRefreshLock`). Without it `saveRow` stores rotations. */
    refreshLock?: RefreshLock;
    /** Access tokens shared with other clients of this sign-in (`processSendTokens`). */
    sharedTokens?: SharedSendTokens;
  },
): OpenEmrFhirClient {
  const dec = (v: string) => (opts.key ? decryptSecret(v, opts.key) : decryptSecret(v));
  const enc = (v: string) => (opts.key ? encryptSecret(v, opts.key) : encryptSecret(v));
  const pull =
    row.pullClientId && row.pullKeyId && row.pullPrivateKeyEnc
      ? { clientId: row.pullClientId, keyId: row.pullKeyId, privateJwk: JSON.parse(dec(row.pullPrivateKeyEnc)) as JsonWebKey }
      : null;
  const send =
    row.sendClientId && row.refreshTokenEnc
      ? {
          clientId: row.sendClientId,
          clientSecret: row.sendClientSecretEnc ? dec(row.sendClientSecretEnc) : null,
          refreshToken: dec(row.refreshTokenEnc),
        }
      : null;
  return createFhirClient({
    baseUrl: row.baseUrl,
    allowPrivate: row.privateNetwork,
    caCertificate: row.caCertificate,
    pinnedCertificateSha256: row.pinnedCertificateSha256,
    pull,
    send,
    http: opts.http,
    now: opts.now,
    sendRefreshLock: opts.refreshLock,
    sharedSendTokens: opts.sharedTokens,
    saveRefreshToken: async (refreshToken, expiresAt) => {
      await opts.saveRow({
        refreshTokenEnc: enc(refreshToken),
        refreshTokenExpiresAt: expiresAt,
        updatedAt: new Date(),
      });
    },
  });
}

/** The database handle the lock runs on (the app's by default; tests pass a scratch one). */
type LockDb = Pick<typeof db, "transaction">;

/**
 * AD5: refresh the send sign-in while holding `SELECT … FOR UPDATE` on the connection row, with
 * the refresh token stored there now (another process may have rotated it since this one read
 * the row), and store the rotated token in the same transaction. A second process waits on the
 * row lock and then refreshes with the newest token, so both stay signed in.
 * The stamp is the stored (encrypted) token afterwards: the shared access-token cache is valid
 * only while the row still holds it (a new sign-in or another process's rotation replaces it).
 */
export function dbRefreshLock(connectionId: string, opts: { key?: Buffer; db?: LockDb } = {}): RefreshLock {
  const dec = (v: string) => (opts.key ? decryptSecret(v, opts.key) : decryptSecret(v));
  const enc = (v: string) => (opts.key ? encryptSecret(v, opts.key) : encryptSecret(v));
  const d = opts.db ?? db;
  return {
    run: (refresh) =>
      d.transaction(async (tx) => {
        const [row] = await tx
          .select({ enc: fhirConnections.refreshTokenEnc })
          .from(fhirConnections)
          .where(eq(fhirConnections.id, connectionId))
          .for("update");
        if (!row) throw new RemoteError("auth", "No OpenEMR server is connected");
        const outcome = await refresh(row.enc ? dec(row.enc) : null);
        let stamp = row.enc;
        if (outcome.rotated) {
          stamp = enc(outcome.rotated.refreshToken);
          await tx
            .update(fhirConnections)
            .set({ refreshTokenEnc: stamp, refreshTokenExpiresAt: outcome.rotated.expiresAt, updatedAt: new Date() })
            .where(eq(fhirConnections.id, connectionId));
        }
        return { outcome, stamp };
      }),
  };
}

/** Send access tokens per connection, shared by the clients this process builds (AD5). */
const processTokens = new Map<string, { token: string; expiresAt: number; stamp: string | null }>();

/**
 * The shared access-token cache for this row's sign-in: a cached token is used only while the
 * row still holds the refresh token it came with (`stamp`), so signing in again, disconnecting
 * or another process's refresh makes clients refresh (under the lock) instead.
 */
export function processSendTokens(row: Pick<FhirConnection, "id" | "refreshTokenEnc">): SharedSendTokens {
  let stampNow = row.refreshTokenEnc ?? null;
  return {
    get() {
      const c = processTokens.get(row.id);
      return c && c.stamp !== null && c.stamp === stampNow ? { token: c.token, expiresAt: c.expiresAt } : null;
    },
    put(value, stamp) {
      stampNow = stamp;
      processTokens.set(row.id, { ...value, stamp });
    },
    clear() {
      processTokens.delete(row.id);
    },
  };
}

/** Forget every shared access token (tests; a disconnect leaves only unusable stamps anyway). */
export function clearProcessSendTokens(): void {
  processTokens.clear();
}

/** clientFromConnection for the app database: rotations under the row lock, shared tokens. */
export function lockedClientFromConnection(
  row: FhirConnection,
  opts: { http?: HttpDeps; key?: Buffer; now?: () => Date; db?: LockDb } = {},
): OpenEmrFhirClient {
  return clientFromConnection(row, {
    saveRow: saveRowFor(row.id),
    http: opts.http,
    key: opts.key,
    now: opts.now,
    refreshLock: dbRefreshLock(row.id, { key: opts.key, db: opts.db }),
    sharedTokens: processSendTokens(row),
  });
}

export async function loadConnection(): Promise<FhirConnection | null> {
  const [row] = await db.select().from(fhirConnections).limit(1);
  return row ?? null;
}

function saveRowFor(id: string) {
  return async (patch: ConnectionPatch) => {
    await db.update(fhirConnections).set(patch).where(eq(fhirConnections.id, id));
  };
}

/**
 * The connected server's client. Throws SecretsNotConfiguredError without FHIR_CONNECTION_KEY and
 * RemoteError "connection" when nothing is connected.
 */
export async function getConnectedClient(
  opts: { http?: HttpDeps } = {},
): Promise<{ connection: FhirConnection; client: OpenEmrFhirClient }> {
  if (!isConfigured()) throw new SecretsNotConfiguredError();
  const connection = await loadConnection();
  if (!connection) throw new RemoteError("connection", "No OpenEMR server is connected");
  return { connection, client: lockedClientFromConnection(connection, { http: opts.http }) };
}

export { openEmrApiBase } from "./openemrInfo";

export interface OpenEmrHttp {
  connection: FhirConnection;
  client: OpenEmrFhirClient;
  /** e.g. https://emr.example.org/apis/default/api */
  apiBase: string;
  /** Request to OpenEMR's own API with the send sign-in (path relative to apiBase). Doesn't throw on error statuses. */
  request(method: string, path: string, init?: RequestInit): Promise<RemoteResponse>;
}

/** For openemrApi.ts (P3-G): same sign-in, address checks and refresh-token handling as FHIR. */
export async function getOpenEmrHttp(opts: { http?: HttpDeps } = {}): Promise<OpenEmrHttp> {
  const { connection, client } = await getConnectedClient(opts);
  return openEmrHttpFor(connection, client);
}

export function openEmrHttpFor(connection: FhirConnection, client: OpenEmrFhirClient): OpenEmrHttp {
  const apiBase = openEmrApiBase(client.http.baseUrl);
  return {
    connection,
    client,
    apiBase,
    request: (method, path, init) =>
      client.authorizedRequest("send", method, `${apiBase}/${path.replace(/^\/+/, "")}`, init),
  };
}

// ── Connect screen steps (P3-D) ──

export interface PreparedConnection {
  /** Insert these (plus createdById); nothing is stored yet. */
  values: NewFhirConnection;
  capabilities: ServerCapabilities;
  /** Plain words for the screen: what to enable in OpenEMR, what won't work. */
  notes: string[];
  send: { ok: boolean; reason?: string };
}

/**
 * Step 1: checks the address (urlRules, then every address it resolves to), reads metadata and
 * SMART configuration, makes the pull key pair and registers both clients. `redirectUri` is the
 * callback route's full URL (registered with OpenEMR, so it must not change later).
 */
export async function prepareConnection(input: {
  baseUrl: string;
  privateNetwork?: boolean;
  /** The organization's own certificate authority (PEM, already checked with caCert.ts), or none. */
  caCertificate?: string | null;
  /** The confirmed server certificate (Q35; fingerprint and expiry, already re-checked), or none. */
  pinnedCertificate?: { sha256: string; expiresAt: Date | null } | null;
  redirectUri: string;
  clientName?: string;
  http?: HttpDeps;
  key?: Buffer;
}): Promise<PreparedConnection> {
  if (!input.key && !isConfigured()) throw new SecretsNotConfiguredError();
  const enc = (v: string) => (input.key ? encryptSecret(v, input.key) : encryptSecret(v));
  const client = createFhirClient({
    baseUrl: input.baseUrl,
    allowPrivate: !!input.privateNetwork,
    caCertificate: input.caCertificate ?? null,
    pinnedCertificateSha256: input.pinnedCertificate?.sha256 ?? null,
    http: input.http,
  });
  const caps = await client.capabilities();
  const notes: string[] = [];
  if (!caps.tokenUrl || !caps.registrationUrl) {
    throw new RemoteError(
      "version",
      "The server doesn't offer SMART sign-in and client registration. In OpenEMR, turn on Admin → Config → Connectors → \"Enable OpenEMR Standard FHIR REST API\".",
    );
  }
  if (!caps.bulkExport) notes.push("The server doesn't list bulk export, so pulling may not work.");
  const name = input.clientName ?? "Firstline";
  const keys = await generatePullKeyPair();
  const pull = await registerPullClient(client.http, caps, {
    publicJwk: keys.publicJwk,
    redirectUri: input.redirectUri,
    clientName: `${name} (pull)`,
  });
  const send = await registerSendClient(client.http, caps, { redirectUri: input.redirectUri, clientName: `${name} (send)` });
  notes.push(`Enable both Firstline clients in OpenEMR: ${OPENEMR_CLIENTS_PATH}.`);
  const support = sendSupport(caps);
  if (!support.ok && support.reason) notes.push(support.reason);
  const { authMethods: _authMethods, ...capabilities } = caps;
  return {
    values: {
      baseUrl: client.http.baseUrl,
      privateNetwork: !!input.privateNetwork,
      caCertificate: input.caCertificate ?? null,
      pinnedCertificateSha256: input.pinnedCertificate?.sha256 ?? null,
      pinnedCertificateExpiresAt: input.pinnedCertificate?.expiresAt ?? null,
      serverSoftware: caps.software,
      serverVersion: caps.version,
      fhirVersion: caps.fhirVersion,
      capabilities: caps.resources,
      pullClientId: pull.clientId,
      pullKeyId: keys.keyId,
      pullPrivateKeyEnc: enc(JSON.stringify(keys.privateJwk)),
      pullPublicJwk: keys.publicJwk as unknown as Record<string, unknown>,
      sendClientId: send.clientId,
      sendClientSecretEnc: send.clientSecret ? enc(send.clientSecret) : null,
    },
    capabilities,
    notes,
    send: support,
  };
}

/** Step 3a: the authorize URL; keep `state` and `verifier` in a short-lived httpOnly cookie. */
export async function startSignIn(
  row: FhirConnection,
  redirectUri: string,
  opts: { http?: HttpDeps } = {},
): Promise<{ url: string; state: string; verifier: string }> {
  if (!row.sendClientId) throw new RemoteError("auth", "The send client isn't registered; connect again");
  const client = createFhirClient({
    baseUrl: row.baseUrl,
    allowPrivate: row.privateNetwork,
    caCertificate: row.caCertificate,
    pinnedCertificateSha256: row.pinnedCertificateSha256,
    http: opts.http,
  });
  const smart = await client.smart();
  if (!smart.authorizeUrl) throw new RemoteError("version", "The server lists no authorize endpoint");
  const pkce = createPkce();
  const state = createState();
  const scopes = usesSmartV1(smart.scopesSupported) ? toV1(SEND_SCOPES_V2) : [...SEND_SCOPES_V2];
  const url = buildAuthorizeUrl({
    http: client.http,
    authorizeUrl: smart.authorizeUrl,
    clientId: row.sendClientId,
    redirectUri,
    scopes,
    state,
    codeChallenge: pkce.challenge,
  });
  return { url, state, verifier: pkce.verifier };
}

/** Step 3b (callback): exchanges the code; returns the patch to store (refresh token encrypted). */
export async function completeSignIn(
  row: FhirConnection,
  input: { code: string; verifier: string; redirectUri: string; http?: HttpDeps; key?: Buffer },
): Promise<ConnectionPatch> {
  if (!row.sendClientId) throw new RemoteError("auth", "The send client isn't registered; connect again");
  const dec = (v: string) => (input.key ? decryptSecret(v, input.key) : decryptSecret(v));
  const enc = (v: string) => (input.key ? encryptSecret(v, input.key) : encryptSecret(v));
  const client = createFhirClient({
    baseUrl: row.baseUrl,
    allowPrivate: row.privateNetwork,
    caCertificate: row.caCertificate,
    pinnedCertificateSha256: row.pinnedCertificateSha256,
    http: input.http,
  });
  const smart = await client.smart();
  if (!smart.tokenUrl) throw new RemoteError("version", "The server lists no token endpoint");
  const result = await exchangeCode({
    http: client.http,
    tokenUrl: smart.tokenUrl,
    clientId: row.sendClientId,
    clientSecret: row.sendClientSecretEnc ? dec(row.sendClientSecretEnc) : null,
    code: input.code,
    redirectUri: input.redirectUri,
    verifier: input.verifier,
  });
  // 8.6.0's metadata has no version; the new sign-in can read it (openemrInfo.ts).
  const version = await fetchOpenEmrVersion(client.http, result.accessToken).catch(() => null);
  const now = new Date();
  return {
    ...(version ? { serverVersion: version } : {}),
    refreshTokenEnc: enc(result.refreshToken),
    refreshTokenExpiresAt: null,
    grantedScopes: result.grantedScopes,
    sendSignedInAs: result.signedInAs,
    lastOkAt: now,
    lastError: null,
    updatedAt: now,
  };
}
