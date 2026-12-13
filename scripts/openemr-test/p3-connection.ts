// Shared by the Phase 3 smoke scripts: the scratch Firstline database's OpenEMR connection, made
// from the clients register-clients.ts left in .state/ (what P3-D's connect screen stores), and
// the real send client factory pointed at the local test server.
//
// Secrets are encrypted with FHIR_CONNECTION_KEY (set it in the shell; never commit it) and never
// printed. Refresh tokens rotate on every use (V6): the newest lives in the database row, and
// saveTokenToState() writes it back to .state/ so the Phase 0 scripts keep working.
//
//   cd apps/web && bun ../../scripts/openemr-test/p3c-send-smoke.ts --factory ../../scripts/openemr-test/p3-connection.ts

import { SQL } from 'bun';
import { FHIR, readState, writeState, type Clients, type UserToken } from './lib';
import { decryptSecret, encryptSecret, isConfigured } from '../../apps/web/lib/fhir/secrets';
import { makeSendClientFactory } from '../../apps/web/lib/fhir/send/index';
import type { SendClientFactory } from '../../apps/web/lib/fhir/send/types';

/** The local test server: development address rules and its self-signed certificate. */
export const TEST_HTTP = { nodeEnv: 'development', insecureLocalTls: true, timeoutMs: 60_000 };

/** The real factory (send/index.ts) with the test server's HTTP settings. */
export const createSendClients: SendClientFactory = makeSendClientFactory({ http: TEST_HTTP });

/** Creates the connection row from .state/ unless one exists; returns its id. */
export async function ensureConnection(sql: SQL, adminEmail = 'amira@demo.firstline.local'): Promise<string> {
  if (!isConfigured()) throw new Error('Set FHIR_CONNECTION_KEY in the shell (any random 32+ characters)');
  const [existing]: Array<{ id: string; base_url: string }> = await sql`SELECT id, base_url FROM fhir_connections LIMIT 1`;
  if (existing) {
    if (existing.base_url !== FHIR) throw new Error('This database is connected to another server');
    return existing.id;
  }
  const clients = readState<Clients>('clients');
  const token = readState<UserToken>('user-token');
  if (!clients || !token) throw new Error('No clients in .state/: run bun scripts/openemr-test/register-clients.ts first');
  const [admin]: Array<{ id: string }> = await sql`SELECT id FROM users WHERE email = ${adminEmail}`;
  const [row]: Array<{ id: string }> = await sql`INSERT INTO fhir_connections
      (base_url, server_software, server_version, fhir_version, pull_client_id, pull_key_id, pull_private_key_enc,
       send_client_id, send_client_secret_enc, refresh_token_enc, granted_scopes, document_category, created_by_id)
    VALUES (${FHIR}, 'OpenEMR', '8.6.0', '4.0.1', ${clients.backend.client_id}, ${clients.backend.kid},
      ${encryptSecret(JSON.stringify(clients.backend.private_jwk))},
      ${clients.user.client_id}, ${encryptSecret(clients.user.client_secret)}, ${encryptSecret(token.refresh_token)},
      ${token.scope}, 'medical_record', ${admin?.id ?? null})
    RETURNING id`;
  return row.id;
}

/** Copies the row's current (rotated) refresh token back to .state/user-token.json. */
export async function saveTokenToState(sql: SQL): Promise<void> {
  const [row]: Array<{ refresh_token_enc: string | null; base_url: string }> =
    await sql`SELECT refresh_token_enc, base_url FROM fhir_connections LIMIT 1`;
  if (!row?.refresh_token_enc || row.base_url !== FHIR) return;
  const stored = readState<UserToken>('user-token');
  if (!stored) return;
  writeState('user-token', { ...stored, refresh_token: decryptSecret(row.refresh_token_enc), last_refreshed_at: new Date().toISOString() });
}
