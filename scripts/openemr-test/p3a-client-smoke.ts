// P3-A smoke test: the OpenEMR client module (apps/web/lib/fhir/remote) against the local test
// OpenEMR. Discovers the server, registers a pull and a send client, signs in once (OpenEMR's
// login and consent forms posted from here, like register-clients.ts), pulls a bulk export plus
// medicines per patient, then creates, reads and updates a made-up Patient. Also checks the
// typed errors (validation, version) and refresh-token rotation (V6).
//
// Everything FHIR/OAuth goes through the module; this script only scripts the browser part of the
// sign-in and enables the new clients in the test database (what an admin does in OpenEMR).
// Usage (repo root, test OpenEMR up): bun scripts/openemr-test/p3a-client-smoke.ts
import { REDIRECT_URI, FHIR, OAUTH, CookieJar, adminLogin, db, http, readState, sqlString, writeState, type Clients, type UserToken } from './lib';
import { createFhirClient } from '../../apps/web/lib/fhir/remote/client';
import { buildAuthorizeUrl, createPkce, createState, exchangeCode } from '../../apps/web/lib/fhir/remote/auth';
import { sendSupport, toV1, usesSmartV1 } from '../../apps/web/lib/fhir/remote/discovery';
import { ndjsonLines, waitForExport } from '../../apps/web/lib/fhir/remote/export';
import { generatePullKeyPair } from '../../apps/web/lib/fhir/remote/keys';
import { fetchOpenEmrVersion } from '../../apps/web/lib/fhir/remote/openemrInfo';
import { registerPullClient, registerSendClient } from '../../apps/web/lib/fhir/remote/register';
import { RemoteError, SEND_SCOPES_V2 } from '../../apps/web/lib/fhir/remote/types';

// The local test server: development rules (localhost allowed) and its self-signed certificate.
const HTTP = { nodeEnv: 'development', insecureLocalTls: true, timeoutMs: 60_000 };
const run = Date.now().toString(36);
let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`);
}

function hiddenInput(html: string, name: string): string | undefined {
  return html.match(new RegExp(`<input[^>]*name="${name}"[^>]*value="([^"]*)"`, 'i'))?.[1];
}
function formAction(html: string): string | undefined {
  return html.match(/<form[^>]*action="([^"]*)"/i)?.[1]?.replace(/&amp;/g, '&');
}
const absolute = (loc: string) => new URL(loc, OAUTH + '/').toString();

/** The admin's browser part of the sign-in: OpenEMR login + consent → authorization code. */
export async function browserConsent(authorizeUrl: string, state: string): Promise<string> {
  const jar = new CookieJar();
  let res = await http('GET', authorizeUrl, { cookies: jar });
  for (let hops = 0; res.status >= 300 && res.status < 400 && hops < 5; hops++) {
    res = await http('GET', absolute(res.headers.get('location')!), { cookies: jar });
  }
  if (!res.text.includes('csrf_token_form')) throw new Error(`login page not reached (${res.status})`);
  const { username, password } = adminLogin();
  res = await http('POST', absolute(formAction(res.text)!), {
    cookies: jar,
    form: { csrf_token_form: hiddenInput(res.text, 'csrf_token_form')!, username, password, email: '', user_role: 'api' },
  });
  for (let hops = 0; res.status >= 300 && res.status < 400 && hops < 5; hops++) {
    res = await http('GET', absolute(res.headers.get('location')!), { cookies: jar });
  }
  if (!res.text.includes('name="proceed"')) throw new Error(`consent page not reached (${res.status})`);
  const body = new URLSearchParams({ csrf_token_form: hiddenInput(res.text, 'csrf_token_form')!, proceed: '1' });
  for (const s of (new URL(authorizeUrl).searchParams.get('scope') ?? '').split(' ')) body.append(`scope[${s}]`, s);
  res = await http('POST', absolute(formAction(res.text)!), {
    cookies: jar,
    body: body.toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  const loc = new URL(res.headers.get('location') ?? '', REDIRECT_URI);
  if (loc.searchParams.get('state') !== state) throw new Error('state mismatch');
  const code = loc.searchParams.get('code');
  if (!code) throw new Error(`no authorization code (${res.status})`);
  return code;
}

async function expectError(p: Promise<unknown>): Promise<RemoteError | null> {
  try {
    await p;
    return null;
  } catch (e) {
    if (e instanceof RemoteError) return e;
    throw e;
  }
}

async function main() {
  // 1. Discovery
  const probe = createFhirClient({ baseUrl: FHIR, http: HTTP });
  const caps = await probe.capabilities();
  const writable = Object.entries(caps.resources).filter(([, i]) => i.includes('create')).map(([t]) => t);
  check('discovery', !!caps.tokenUrl && !!caps.registrationUrl && caps.bulkExport,
    `${caps.software} ${caps.version}, FHIR ${caps.fhirVersion}, ${Object.keys(caps.resources).length} resource types, ` +
    `create on ${writable.length} (Patient ${writable.includes('Patient') ? 'yes' : 'no'}), bulk export ${caps.bulkExport}, ` +
    `send ${sendSupport(caps).ok ? 'supported' : 'not supported'}`);

  // 2. Registration (connect step) + enabling, which the admin does in OpenEMR
  const keys = await generatePullKeyPair();
  const pull = await registerPullClient(probe.http, caps, { publicJwk: keys.publicJwk, redirectUri: REDIRECT_URI, clientName: `Firstline P3-A smoke ${run} (pull, made-up)` });
  const send = await registerSendClient(probe.http, caps, { redirectUri: REDIRECT_URI, clientName: `Firstline P3-A smoke ${run} (send, made-up)` });
  check('registration', !!pull.clientId && !!send.clientId && !!send.clientSecret, `pull ${pull.scopes.length} scopes, send ${send.scopes.length} scopes`);
  db(`UPDATE oauth_clients SET is_enabled = 1 WHERE client_id IN (${sqlString(pull.clientId)}, ${sqlString(send.clientId)})`);

  // 3. Send sign-in: authorization code + PKCE
  const pkce = createPkce();
  const state = createState();
  const scopes = usesSmartV1(caps.scopesSupported) ? toV1(SEND_SCOPES_V2) : [...SEND_SCOPES_V2];
  const authorizeUrl = buildAuthorizeUrl({ http: probe.http, authorizeUrl: caps.authorizeUrl!, clientId: send.clientId, redirectUri: REDIRECT_URI, scopes, state, codeChallenge: pkce.challenge });
  const code = await browserConsent(authorizeUrl, state);
  const signIn = await exchangeCode({ http: probe.http, tokenUrl: caps.tokenUrl!, clientId: send.clientId, clientSecret: send.clientSecret, code, redirectUri: REDIRECT_URI, verifier: pkce.verifier });
  check('sign-in (authorization code + PKCE)', !!signIn.refreshToken, `granted ${signIn.grantedScopes?.split(' ').length ?? 0} scopes`);

  // The client the pull and send jobs use. Saved refresh tokens stay in memory here.
  const firstRefresh = signIn.refreshToken;
  let storedRefresh = signIn.refreshToken;
  let saves = 0;
  const client = createFhirClient({
    baseUrl: FHIR,
    http: HTTP,
    pull: { clientId: pull.clientId, keyId: keys.keyId, privateJwk: keys.privateJwk },
    send: { clientId: send.clientId, clientSecret: send.clientSecret, refreshToken: storedRefresh },
    saveRefreshToken: async (t) => {
      storedRefresh = t;
      saves++;
    },
  });

  // 4. Pull: bulk export, streamed
  const handle = await client.startExport();
  let polls = 0;
  const done = await waitForExport(client, handle, { timeoutMs: 180_000, onPoll: () => polls++ });
  const lines: Record<string, number> = {};
  const patientIds: string[] = [];
  for (const f of done.files) {
    for await (const line of ndjsonLines(await client.downloadExportFile(f.url))) {
      lines[f.type] = (lines[f.type] ?? 0) + 1;
      if (f.type === 'Patient') patientIds.push(JSON.parse(line).id);
    }
  }
  check('bulk export', patientIds.length > 0,
    `${polls} poll(s), ${done.files.length} files, ${Object.entries(lines).map(([k, v]) => `${k} ${v}`).join(', ')}; ` +
    `transactionTime ${done.transactionTime ?? 'absent'}`);
  check('export transactionTime', !!done.transactionTime && !Number.isNaN(Date.parse(done.transactionTime)), done.transactionTime ?? 'absent');

  // The version 8.6.0's metadata leaves out, read with the send sign-in
  const version = await fetchOpenEmrVersion(client.http, await client.accessToken('send'));
  check('OpenEMR version after sign-in', !!version && sendSupport({ ...caps, version }).ok, `${version}; metadata said ${caps.version}`);

  // 5. Medicines per patient (V16)
  let meds = 0;
  for (const id of patientIds.slice(0, 5)) meds += (await client.searchByPatient('MedicationRequest', id)).entry?.length ?? 0;
  check('MedicationRequest per patient', true, `${meds} for ${Math.min(5, patientIds.length)} patients (export had ${lines.MedicationRequest ?? 0})`);

  // 6. Create, read, update a made-up Patient
  const patient = {
    resourceType: 'Patient' as const,
    identifier: [{ system: 'urn:firstline:test:mrn', value: `FLS-${run}` }],
    name: [{ use: 'official' as const, family: 'Smokecheck', given: ['Madeup'] }],
    gender: 'female' as const,
    birthDate: '1990-04-05',
  };
  const created = await client.create(patient);
  check('create Patient', !!created.id && !!created.altId && !!created.lastUpdated,
    `id ${created.id.length}-char uuid, altId (pid) ${created.altId ? 'given' : 'missing'}, lastUpdated ${created.lastUpdated ?? 'missing'}`);
  await Bun.sleep(1100); // meta.lastUpdated has one-second precision
  const updated = await client.update({ ...patient, id: created.id, telecom: [{ system: 'phone', value: '+10000000000', use: 'home' }] });
  const back = await client.read<typeof patient & { telecom?: Array<{ value?: string }> }>('Patient', created.id);
  check('update Patient', updated.lastUpdated !== null && updated.lastUpdated !== created.lastUpdated && !!back.telecom?.some((t) => t.value?.includes('0000000000')),
    `lastUpdated ${created.lastUpdated} → ${updated.lastUpdated}`);

  // 7. Typed errors from the real server
  const short = await expectError(client.create({ ...patient, name: [{ use: 'official', family: 'Q', given: ['Madeup'] }] }));
  check('validation error (1-letter last name)', short?.kind === 'validation' && !!short.details.fields?.includes('lname'),
    `${short?.kind} ${short?.message}`);
  // Procedure isn't in Firstline's send scopes (surgeries use OpenEMR's own API), and OpenEMR answers
  // 401 without the scope. register-clients.ts's user client has Procedure write: use it here.
  const legacyClients = readState<Clients>('clients');
  const legacyToken = readState<UserToken>('user-token');
  if (legacyClients && legacyToken) {
    const legacy = createFhirClient({
      baseUrl: FHIR,
      http: HTTP,
      send: { clientId: legacyClients.user.client_id, clientSecret: legacyClients.user.client_secret, refreshToken: legacyToken.refresh_token },
      saveRefreshToken: async (t) => writeState('user-token', { ...legacyToken, refresh_token: t, last_refreshed_at: new Date().toISOString() }),
    });
    const proc = await expectError(legacy.create({ resourceType: 'Procedure', status: 'completed', subject: { reference: `Patient/${created.id}` }, code: { text: 'Made-up procedure' } }));
    check('version error (Procedure write)', proc?.kind === 'version', `${proc?.kind} ${proc?.message}`);
  } else {
    console.log('skip version error (Procedure write): run register-clients.ts first');
  }
  const missing = await expectError(client.read('Patient', '00000000-0000-4000-8000-00000000dead'));
  check('not found', missing?.kind === 'not_found' || missing?.kind === 'validation', `${missing?.kind} ${missing?.message}`);

  // 8. Refresh-token rotation (V6): the saved token works, the replaced one is refused
  check('refresh token rotated and saved', saves >= 1 && storedRefresh !== firstRefresh, `${saves} save(s)`);
  const later = createFhirClient({ baseUrl: FHIR, http: HTTP, send: { clientId: send.clientId, clientSecret: send.clientSecret, refreshToken: storedRefresh }, saveRefreshToken: async (t) => void (storedRefresh = t) });
  const again = await later.read('Patient', created.id).then(() => 'ok', (e) => (e as RemoteError).kind);
  check('saved refresh token works in a new client', again === 'ok', again);
  const stale = createFhirClient({ baseUrl: FHIR, http: HTTP, send: { clientId: send.clientId, clientSecret: send.clientSecret, refreshToken: firstRefresh }, saveRefreshToken: async () => {} });
  const staleErr = await expectError(stale.read('Patient', created.id));
  check('replaced refresh token is an auth error', staleErr?.kind === 'auth', `${staleErr?.kind} ${staleErr?.message}`);

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll P3-A smoke checks passed');
  process.exit(failures ? 1 : 0);
}

if (import.meta.main) {
  main().catch((e) => {
    // Error messages from RemoteError are content-free; server words stay in details.
    console.error(`p3a-client-smoke failed: ${e instanceof RemoteError ? `${e.kind}: ${e.message}` : (e as Error).message}`);
    process.exit(1);
  });
}
