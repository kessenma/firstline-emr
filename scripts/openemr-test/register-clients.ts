// Registers the two API clients Firstline uses against the local test OpenEMR, enables them,
// and signs in once with the authorization-code flow to store a refresh token.
//
//   1. backend: private_key_jwt (generated RSA key), system/ read + bulk export scopes.
//   2. user:    confidential client, authorization code + offline_access, FHIR user/ write
//               scopes and OpenEMR's own API scopes (documents, surgeries, patients).
//
// Keys, secrets and tokens go to .state/ (gitignored). Nothing secret is printed.
// Usage: bun scripts/openemr-test/register-clients.ts [--force]
import { generateKeyPairSync, randomUUID, createHash, randomBytes } from 'node:crypto';
import {
  OAUTH, FHIR, REDIRECT_URI, TOKEN_URL, CookieJar, adminLogin, backendToken, db, http, readState,
  refreshUserToken, sqlString, writeState, type Clients, type UserToken,
} from './lib';

const BACKEND_SCOPE = [
  'openid', 'api:fhir',
  ...['Patient', 'Condition', 'AllergyIntolerance', 'MedicationRequest', 'Procedure', 'Encounter',
    'Observation', 'DocumentReference', 'Practitioner', 'Organization', 'Group', 'Binary']
    .map((r) => (r === 'Binary' ? 'system/Binary.read' : `system/${r}.rs`)),
  'system/*.$export', 'system/Patient.$export', 'system/Group.$export', 'system/*.$bulkdata-status',
].join(' ');

const FHIR_WRITE = ['Patient', 'Condition', 'AllergyIntolerance', 'MedicationRequest', 'Procedure', 'Encounter', 'Observation'];
export const USER_SCOPE = [
  'openid', 'offline_access', 'api:fhir', 'api:oemr',
  ...FHIR_WRITE.flatMap((r) => [`user/${r}.rs`, `user/${r}.cud`]),
  'user/DocumentReference.rs', 'user/Practitioner.rs',
  'user/patient.crus', 'user/document.crs', 'user/surgery.cruds', 'user/medical_problem.cruds',
  'user/allergy.cruds', 'user/medication.cruds', 'user/encounter.crus', 'user/vital.crus',
  'user/prescription.crds',
].join(' ');

/** SMART v1 spelling for servers without v2 scopes (7.0.x answers invalid_scope to `.rs`). */
export function toV1(scope: string): string {
  const out: string[] = [];
  for (const sc of scope.split(' ')) {
    const m = sc.match(/^((?:system|user|patient)\/[^.]+)\.([cruds]+)$/);
    if (!m) { out.push(sc); continue; }
    if (/[rs]/.test(m[2])) out.push(`${m[1]}.read`);
    if (/[cud]/.test(m[2])) out.push(`${m[1]}.write`);
  }
  return [...new Set(out)].join(' ');
}

async function register(body: Record<string, unknown>, what: string) {
  let res = await http('POST', `${OAUTH}/registration`, { body });
  for (let attempt = 0; attempt < 3 && res.status === 400; attempt++) {
    const desc = String(res.json?.error_description ?? '');
    if (desc.includes('token_endpoint_auth_method') && body.token_endpoint_auth_method === 'private_key_jwt') {
      // 7.0.x lists only the client_secret methods; a registered JWKS still enables JWT assertions.
      const { token_endpoint_auth_method: _drop, ...rest } = body;
      body = rest;
      console.log(`${what}: server has no private_key_jwt method; registering with jwks only`);
    } else if (res.json?.error === 'invalid_scope' && toV1(String(body.scope)) !== body.scope) {
      body = { ...body, scope: toV1(String(body.scope)) };
      console.log(`${what}: server takes SMART v1 scopes only; registering with .read/.write`);
    } else if (res.json?.error === 'invalid_scope') {
      // Find the scopes this server refuses, one registration per scope (old images only), and
      // register without them.
      const base = ['openid', 'api:fhir', 'api:oemr'];
      const dropped: string[] = [];
      for (const s of String(body.scope).split(' ').filter((x) => !base.includes(x) && x !== 'offline_access')) {
        const probe = await http('POST', `${OAUTH}/registration`, { body: { ...body, client_name: 'scope probe', scope: [...base, s].join(' ') } });
        if (probe.json?.error === 'invalid_scope') dropped.push(s);
      }
      if (!dropped.length) break;
      body = { ...body, scope: String(body.scope).split(' ').filter((s) => !dropped.includes(s)).join(' ') };
      console.log(`${what}: server refuses ${dropped.join(' ')}; registering without them`);
    } else {
      break;
    }
    res = await http('POST', `${OAUTH}/registration`, { body });
  }
  if (res.status !== 201 && !(res.status === 200 && res.json?.client_id)) throw new Error(`${what} registration failed: ${res.status} ${res.json?.error ?? ''} ${res.json?.error_description ?? ''}`);
  return { json: res.json, scope: String(body.scope) };
}

async function registerBackend() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const kid = randomUUID();
  const pub = { ...(publicKey.export({ format: 'jwk' }) as JsonWebKey), kid, alg: 'RS384', use: 'sig' };
  const { json, scope } = await register({
    application_type: 'private',
    client_name: 'Firstline test backend (made-up)',
    redirect_uris: [REDIRECT_URI],
    token_endpoint_auth_method: 'private_key_jwt',
    jwks: { keys: [pub] },
    scope: BACKEND_SCOPE,
  }, 'backend');
  return { client_id: json.client_id as string, kid, private_jwk: privateKey.export({ format: 'jwk' }) as JsonWebKey, scope };
}

async function registerUser() {
  const { json, scope } = await register({
    application_type: 'private',
    client_name: 'Firstline test sender (made-up)',
    redirect_uris: [REDIRECT_URI],
    token_endpoint_auth_method: 'client_secret_post',
    scope: USER_SCOPE,
  }, 'user');
  return { client_id: json.client_id as string, client_secret: json.client_secret as string, scope };
}

function enable(clientId: string) {
  // Same effect as Administration → System → API Clients → Enable.
  db(`UPDATE oauth_clients SET is_enabled = 1 WHERE client_id = ${sqlString(clientId)}`);
}

function hiddenInput(html: string, name: string): string | undefined {
  const re = new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]*)"`, 'i');
  return html.match(re)?.[1];
}

function formAction(html: string): string | undefined {
  return html.match(/<form[^>]*action="([^"]*)"/i)?.[1]?.replace(/&amp;/g, '&');
}

function absolute(loc: string): string {
  return new URL(loc, OAUTH + '/').toString();
}

/** Authorization-code flow, scripted against OpenEMR's own login and consent pages. */
export async function authorizationCodeSignIn(user: { client_id: string; client_secret: string }, scope: string): Promise<any> {
  const jar = new CookieJar();
  const state = randomUUID();
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const q = new URLSearchParams({
    response_type: 'code', client_id: user.client_id, redirect_uri: REDIRECT_URI, scope, state,
    aud: FHIR, code_challenge: challenge, code_challenge_method: 'S256',
  });
  let res = await http('GET', `${OAUTH}/authorize?${q}`, { cookies: jar });
  let hops = 0;
  while (res.status >= 300 && res.status < 400 && hops++ < 5) {
    res = await http('GET', absolute(res.headers.get('location')!), { cookies: jar });
  }
  if (!res.text.includes('csrf_token_form')) throw new Error(`login page not reached (status ${res.status})`);
  const { username, password } = adminLogin();
  res = await http('POST', absolute(formAction(res.text)!), {
    cookies: jar,
    form: { csrf_token_form: hiddenInput(res.text, 'csrf_token_form')!, username, password, email: '', user_role: 'api' },
  });
  hops = 0;
  while (res.status >= 300 && res.status < 400 && hops++ < 5) {
    res = await http('GET', absolute(res.headers.get('location')!), { cookies: jar });
  }
  if (!res.text.includes('name="proceed"')) throw new Error(`consent page not reached (status ${res.status})`);
  const form: Record<string, string> = { csrf_token_form: hiddenInput(res.text, 'csrf_token_form')!, proceed: '1' };
  const body = new URLSearchParams(form);
  for (const s of scope.split(' ')) body.append(`scope[${s}]`, s);
  res = await http('POST', absolute(formAction(res.text)!), {
    cookies: jar,
    body: body.toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const loc = res.headers.get('location') ?? '';
  const code = loc.startsWith(REDIRECT_URI) ? new URL(loc).searchParams.get('code') : null;
  if (!code) throw new Error(`no authorization code (status ${res.status})`);
  if (new URL(loc).searchParams.get('state') !== state) throw new Error('state mismatch');
  const tok = await http('POST', TOKEN_URL, {
    form: {
      grant_type: 'authorization_code', client_id: user.client_id, client_secret: user.client_secret,
      redirect_uri: REDIRECT_URI, code, code_verifier: verifier,
    },
  });
  if (tok.status !== 200) throw new Error(`token exchange failed: ${tok.status} ${tok.json?.error ?? ''}`);
  return tok.json;
}

async function main() {
  const force = process.argv.includes('--force');
  let clients = readState<Clients>('clients');
  if (clients && !force) {
    // Reuse when both clients still exist on this server (a reset deletes .state/ too).
    const rows = db(`SELECT client_id, is_enabled FROM oauth_clients WHERE client_id IN (${sqlString(clients.backend.client_id)}, ${sqlString(clients.user.client_id)})`);
    if (rows.length !== 2) clients = null;
  } else {
    clients = null;
  }
  if (!clients) {
    clients = { backend: await registerBackend(), user: await registerUser() };
    writeState('clients', clients);
    console.log('Registered backend and user clients (ids and keys in .state/clients.json).');
  } else {
    console.log('Clients already registered; reusing .state/clients.json.');
  }
  enable(clients.backend.client_id);
  enable(clients.user.client_id);

  const bt = await backendToken();
  if (bt.status !== 200 || !bt.token) throw new Error(`backend token failed: ${bt.status} ${bt.json?.error ?? ''} ${bt.json?.error_description ?? ''}`);
  console.log(`Backend token ok, scope count: ${String(bt.json.scope ?? '').split(' ').length}`);

  const stored = readState<UserToken>('user-token');
  if (stored && !force) {
    const r = await refreshUserToken(clients.user, stored.refresh_token);
    if (r.status === 200 && r.json?.refresh_token) {
      writeState('user-token', { ...stored, refresh_token: r.json.refresh_token, last_refreshed_at: new Date().toISOString() });
      console.log('Stored refresh token still works; rotated it.');
      return;
    }
    console.log(`Stored refresh token refused (${r.status}); signing in again.`);
  }
  const tok = await authorizationCodeSignIn(clients.user, clients.user.scope);
  if (!tok.refresh_token) throw new Error('no refresh token returned (offline_access not granted?)');
  writeState('user-token', { refresh_token: tok.refresh_token, obtained_at: new Date().toISOString(), scope: tok.scope });
  console.log(`Authorization-code sign-in ok; refresh token stored. Granted scope count: ${String(tok.scope).split(' ').length}`);
}

if (import.meta.main) {
  main().catch((e) => {
    console.error(`register-clients failed: ${e.message}`);
    process.exit(1);
  });
}
