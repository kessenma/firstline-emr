// Sync Streams migration spike: every check in one file. See README.md.
//   node run.mjs <phase ...>      phases: validate equiv values shapes limits switch storage
// Needs the database from setup.sh. Starts and stops the pss-* services itself through
// `docker compose`; run.sh tears everything down at the end.
import { createHmac } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '../..');
const RUN = join(HERE, '.run');
const RESULTS = join(HERE, 'results');
mkdirSync(join(RESULTS, 'logs'), { recursive: true });

export const SECRET = 'pss-made-up-jwt-secret-0123456789abcdef';
const ADMIN_TOKEN = 'pss-made-up-admin-token';
const PORTS = { old: 56561, new: 56562, alt: 56563, rust: 56564, prod: 56565 };
const PG = 'postgres://postgres:pss-made-up-pw@127.0.0.1:56532/fl_app';

// ---------------------------------------------------------------- helpers

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function token(sub, { lifetime = 3600 } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: 'firstline-emr-key' }));
  const body = b64url(JSON.stringify({ sub, aud: 'powersync', iss: 'https://firstline.care', iat: now, exp: now + lifetime }));
  const sig = b64url(createHmac('sha256', SECRET).update(`${head}.${body}`).digest());
  return `${head}.${body}.${sig}`;
}

export function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: HERE, encoding: 'utf8', ...opts });
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

export function psql(sql, db = 'fl_app') {
  const r = spawnSync('psql', ['-X', '-At', '-F', '\t', '-h', '127.0.0.1', '-p', '56532', '-U', 'postgres', '-d', db, '-c', sql], {
    encoding: 'utf8',
    env: { ...process.env, PGPASSWORD: 'pss-made-up-pw' },
  });
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`);
  return r.stdout.trim();
}

const results = existsSync(join(RESULTS, 'results.json')) ? JSON.parse(readFileSync(join(RESULTS, 'results.json'), 'utf8')) : {};
function record(key, value) {
  results[key] = value;
  writeFileSync(join(RESULTS, 'results.json'), JSON.stringify(results, null, 2) + '\n');
}
function note(line) {
  console.log(line);
  appendFileSync(join(RESULTS, 'run.log'), `${new Date().toISOString()} ${line}\n`);
}

/** The service config, as apps/powersync-server/entrypoint.sh writes it, plus api.tokens. */
export function serviceConfig(name, { storage = 'postgresql', key = 'sync_config', limits = 5000, extra = '', mongoDb = `pss_${name}` } = {}) {
  const storageBlock =
    storage === 'mongodb'
      ? `storage:\n  type: mongodb\n  uri: mongodb://pss-mongo:27017/${mongoDb}\n${extra}`
      : `storage:\n  type: postgresql\n  uri: postgresql://pss_repl:pss-made-up-repl@pss-pg:5432/pss_st_${name}\n  sslmode: disable\n${extra}`;
  const limitBlock = limits
    ? `  parameters:\n    max_buckets_per_connection: ${limits}\n    max_parameter_query_results: ${limits}\n`
    : '';
  return `replication:
  connections:
    - type: postgresql
      uri: postgresql://pss_repl:pss-made-up-repl@pss-pg:5432/fl_app
      sslmode: disable
${storageBlock}
port: 6061
${key}:
  path: /config/sync.yaml
api:
  tokens: [${ADMIN_TOKEN}]
${limitBlock}client_auth:
  supabase: false
  jwks:
    keys:
      - kid: "firstline-emr-key"
        kty: oct
        k: ${b64url(SECRET)}
        alg: HS256
  audience: ["powersync", "powersync-dev"]
  issuer: https://firstline.care
telemetry:
  disable_telemetry_sharing: true
logging:
  level: info
  format: json
`;
}

/** Start (or recreate) one service with a sync file and config; wait until it answers. */
export async function startService(name, syncYaml, configOpts = {}) {
  mkdirSync(join(RUN, name), { recursive: true });
  writeFileSync(join(RUN, name, 'sync.yaml'), syncYaml);
  writeFileSync(join(RUN, name, 'config.yaml'), serviceConfig(name, configOpts));
  const profiles = ['--profile', 'svc', ...(configOpts.storage === 'mongodb' ? ['--profile', 'mongo'] : [])];
  const r = sh('docker', ['compose', ...profiles, 'up', '-d', '--force-recreate', '--no-deps', name]);
  if (r.code !== 0) throw new Error(r.out);
  const since = Date.now();
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORTS[name]}/probes/liveness`);
      if (res.ok) return since;
    } catch {}
    const st = sh('docker', ['inspect', '-f', '{{.State.Status}}', `pss-${name}`]).out.trim();
    if (st === 'exited') break;
    await sleep(1000);
  }
  throw new Error(`pss-${name} did not come up:\n${logs(name).slice(-3000)}`);
}

export function stopService(name) {
  sh('docker', ['compose', '--profile', 'svc', '--profile', 'mongo', 'rm', '-s', '-f', name]);
}

export function logs(name) {
  return sh('docker', ['logs', `pss-${name}`]).out;
}
export function saveLogs(name, label) {
  writeFileSync(join(RESULTS, 'logs', `${label}.log`), logs(name));
}

/** Log lines a service wrote about the sync config, the replication and errors. */
export function logLines(name, re = /warn|error|Sync config|sync rules|Activated|PSYNC_/i) {
  return logs(name)
    .split('\n')
    .filter((l) => re.test(l))
    .map((l) => {
      try {
        const j = JSON.parse(l);
        return `${j.level}: ${j.message}`;
      } catch {
        return l;
      }
    });
}

export async function admin(name, path, body = {}) {
  const res = await fetch(`http://127.0.0.1:${PORTS[name]}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${ADMIN_TOKEN}` },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

/**
 * Wait until the service's active sync config is the file it was started with and has
 * replicated. (Right after a restart the old config is still the active one and nothing is
 * deploying yet; comparing the content avoids reading that as "ready".)
 */
export async function waitActive(name, timeoutMs = 600_000) {
  const until = Date.now() + timeoutMs;
  const expected = existsSync(join(RUN, name, 'sync.yaml')) ? readFileSync(join(RUN, name, 'sync.yaml'), 'utf8') : null;
  let last;
  while (Date.now() < until) {
    last = await admin(name, '/api/admin/v1/diagnostics', { sync_rules_content: true }).catch((e) => ({ body: String(e) }));
    const d = last.body?.data ?? last.body;
    const active = d?.active_sync_rules;
    const same = expected == null || active?.content == null || active.content === expected;
    if (active && same && !d.deploying_sync_rules && active.connections?.[0]?.initial_replication_done) {
      delete active.content;
      return d;
    }
    await sleep(1500);
  }
  const d = last?.body?.data ?? last?.body;
  if (d?.active_sync_rules) delete d.active_sync_rules.content;
  if (d?.deploying_sync_rules) delete d.deploying_sync_rules.content;
  throw new Error(`pss-${name}: config never became active: ${JSON.stringify(last?.body).slice(0, 2000)}`);
}

/**
 * One sync, as a phone's first connection: POST /sync/stream, read NDJSON until the first
 * checkpoint_complete. Returns the checkpoint, every op, the order of the lines and timings.
 */
export async function syncOnce(name, userId, { buckets = [], timeoutMs = 180_000, streams } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = Date.now();
  const body = { buckets, include_checksum: true, raw_data: true, client_id: 'pss-spike' };
  if (streams) body.streams = streams;
  const res = await fetch(`http://127.0.0.1:${PORTS[name]}/sync/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token(userId)}` },
    body: JSON.stringify(body),
    signal: ctrl.signal,
  });
  if (res.status !== 200) {
    clearTimeout(timer);
    return { status: res.status, error: await res.text() };
  }
  const out = { status: 200, checkpoint: null, ops: [], events: [], ms: 0 };
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let done = false;
  try {
    while (!done) {
      const { value, done: end } = await reader.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        const at = Date.now() - t0;
        if (msg.checkpoint) {
          out.checkpoint = msg.checkpoint;
          out.events.push({ at, kind: 'checkpoint', buckets: msg.checkpoint.buckets.length });
        } else if (msg.data) {
          for (const op of msg.data.data) out.ops.push({ bucket: msg.data.bucket, ...op });
          out.events.push({ at, kind: 'data', bucket: msg.data.bucket, n: msg.data.data.length });
        } else if (msg.partial_checkpoint_complete) {
          out.events.push({ at, kind: 'partial', priority: msg.partial_checkpoint_complete.priority });
        } else if (msg.checkpoint_complete) {
          out.events.push({ at, kind: 'complete' });
          done = true;
          break;
        } else if (msg.checkpoint_diff) {
          out.events.push({ at, kind: 'diff' });
        } else {
          out.events.push({ at, kind: Object.keys(msg)[0] });
        }
      }
    }
  } catch (e) {
    out.error = String(e);
  } finally {
    clearTimeout(timer);
    ctrl.abort();
  }
  out.ms = Date.now() - t0;
  return out;
}

/** What a client ends up holding: per table, id → the set of distinct row payloads. */
export function holdings(sync) {
  const perBucket = new Map();
  for (const op of sync.ops) {
    if (op.op !== 'PUT' && op.op !== 'REMOVE') continue;
    const k = `${op.bucket}\u0000${op.object_type}\u0000${op.object_id}\u0000${op.subkey ?? ''}`;
    perBucket.set(k, op);
  }
  const tables = {};
  for (const op of perBucket.values()) {
    if (op.op !== 'PUT') continue;
    const t = (tables[op.object_type] ??= {});
    (t[op.object_id] ??= new Set()).add(typeof op.data === 'string' ? op.data : JSON.stringify(op.data));
  }
  return tables;
}

export function bucketPriorities(sync) {
  const by = {};
  for (const b of sync.checkpoint?.buckets ?? []) by[b.priority ?? 3] = (by[b.priority ?? 3] ?? 0) + 1;
  return by;
}

// ---------------------------------------------------------------- inputs

const GEN = join(HERE, 'generated');
const oldRules = () => readFileSync(join(GEN, 'sync-rules.input.yaml'), 'utf8');
const quotedRules = () => readFileSync(join(GEN, 'sync-rules.quoted.yaml'), 'utf8');
const draft = () => readFileSync(join(GEN, 'sync-streams.tool-draft.yaml'), 'utf8');

/** Edition 3 with the edition 2 fixes switched off (the README's S3). */
export function fixesOff(yaml) {
  return yaml.replace(
    /^config:\n  edition: 3\n/m,
    'config:\n  edition: 3\n  timestamps_iso8601: false\n  custom_postgres_types: false\n  fixed_json_extract: false\n',
  );
}

/** The tool's precedence slip in case_list_mission, with the brackets put back. */
export function bracketed(yaml) {
  return yaml.replace(
    /WHERE (\w+)\.mission_id = bucket0\.mission_id OR \1\.mission_id = bucket1\.mission_id AND /g,
    'WHERE ($1.mission_id = bucket0.mission_id OR $1.mission_id = bucket1.mission_id) AND ',
  );
}

/**
 * The tool's version of a definition with two parameter queries (case_list_mission) joins both
 * CTEs in one FROM: a row then needs a match in both, and the OR drops the demo_space filter from
 * its first branch. Written as the old file means it: one query per parameter query.
 */
export function splitTwoParams(yaml) {
  return yaml.replace(
    /^( +)- "SELECT (.+?) FROM (\S+?)( AS \\"\w+\\"| AS \w+)?,case_list_mission_param0 AS bucket0,case_list_mission_param1 AS bucket1 WHERE (\w+)\.mission_id = bucket0\.mission_id OR \5\.mission_id = bucket1\.mission_id AND (.+)"$/gm,
    (_, ind, cols, table, alias = '', t, rest) =>
      [0, 1]
        .map((n) => `${ind}- "SELECT ${cols} FROM ${table}${alias},case_list_mission_param${n} AS bucket WHERE ${t}.mission_id = bucket.mission_id AND ${rest}"`)
        .join('\n'),
  );
}

/** The aliases the tool left bare (`AS case_list`), quoted as the service's warning asks. */
export function aliasQuoted(yaml) {
  return yaml.replace(/ AS (case_list|patient_list),/g, ' AS \\"$1\\",');
}

/** The spike's candidate: the tool's draft with the fixes above. */
export const candidate = () => splitTwoParams(aliasQuoted(fixesOff(draft())));

/**
 * The candidate split into one stream per old bucket definition, named as the definition, with
 * its priority. Each query names its definition through the CTE it joins (`<name>_param`), so
 * the split needs no SQL parsing and no trust in the tool's comments.
 */
export function splitNamed(yaml, rulesYaml = oldRules()) {
  const order = [...rulesYaml.matchAll(/^  ([a-z_0-9]+):\s*$/gm)].map((m) => m[1]);
  const priority = {};
  for (const name of order) {
    const block = rulesYaml.slice(rulesYaml.indexOf(`\n  ${name}:\n`) + 1).split(/\n  [a-z_0-9]+:\n/)[0];
    const m = /^    priority: (\d)/m.exec(block);
    if (m) priority[name] = m[1];
  }
  const ctes = {};
  for (const m of yaml.matchAll(/^      (\w+_param\d?): (.+)$/gm)) ctes[m[1]] = m[2];
  const byDef = {};
  for (const m of yaml.matchAll(/^      - (".+")$/gm)) {
    const used = [...m[1].matchAll(/,(\w+_param\d?) AS bucket\d?/g)].map((x) => x[1]);
    if (used.length !== 1) throw new Error(`query joins ${used.length} CTEs: ${m[1].slice(0, 120)}`);
    const def = used[0].replace(/_param\d?$/, '');
    (byDef[def] ??= { ctes: new Set(), queries: [] }).ctes.add(used[0]);
    byDef[def].queries.push(m[1]);
  }
  const head = yaml.slice(0, yaml.indexOf('\nstreams:\n') + 1).replace(/^# yaml-language-server.*\n|^# Adds YAML Schema.*\n/gm, '');
  let out = `${head}streams:\n`;
  for (const def of order) {
    const d = byDef[def];
    if (!d) throw new Error(`no queries for ${def}`);
    out += `  ${def}:\n    auto_subscribe: true\n${priority[def] ? `    priority: ${priority[def]}\n` : ''}    with:\n`;
    for (const c of [...d.ctes].sort()) out += `      ${c}: ${ctes[c]}\n`;
    out += `    queries:\n${d.queries.map((q) => `      - ${q}\n`).join('')}`;
  }
  return out;
}
export const named = () => splitNamed(candidate());

/** Each distinct message once, with how many times it came. */
function distinct(list) {
  const m = new Map();
  for (const x of list) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].map(([x, n]) => (n > 1 ? `${n}x ${x}` : x));
}

/** The accounts the README lists, looked up in the spike's database. */
export function accounts() {
  const id = (email) => psql(`select id from users where email = '${email}'`);
  const visitors = psql(`select id || ' ' || email from users where email like '%@visitor.demo.firstline.local' order by email`)
    .split('\n')
    .map((l) => l.split(' '));
  const byPrefix = (p) => visitors.find(([, e]) => e.startsWith(p))?.[0];
  return {
    'admin (amira, triage + admin)': id('amira@demo.firstline.local'),
    'admin (omar, doctor + admin)': id('omar@demo.firstline.local'),
    'triage (karim)': id('karim@demo.firstline.local'),
    'triage + planner (huda)': id('huda@demo.firstline.local'),
    'clinician on care teams (sara, planner, left one team)': id('sara@demo.firstline.local'),
    'clinician, team + specialty, mission member (james)': id('james@demo.firstline.local'),
    'clinician off the care team, left a mission (lina)': id('lina@demo.firstline.local'),
    'heaviest clinician (youssef, 1,100+ charts)': id('youssef@demo.firstline.local'),
    'anesthesia lead (rana)': id('rana@demo.firstline.local'),
    'pending approval (nadia)': id('nadia@demo.firstline.local'),
    'denied (tom)': id('tom@demo.firstline.local'),
    'demo visitor A (doctor, own space)': byPrefix('doctor-'),
    'demo visitor B (admin rights, own space)': byPrefix('admin-'),
    'no such account': '00000000-0000-4000-8000-000000000000',
  };
}

// ---------------------------------------------------------------- phases

const phases = {};

phases.candidate = async () => {
  writeFileSync(join(GEN, 'sync-streams.candidate.yaml'), candidate());
  writeFileSync(join(GEN, 'sync-streams.named.yaml'), named());
  note('wrote generated/sync-streams.candidate.yaml and sync-streams.named.yaml');
};

/** Phase 0's change: the old rules with `key` and `plan` quoted. Same rows? */
phases.quoted = async () => {
  await startService('old', oldRules());
  await startService('alt', quotedRules());
  await Promise.all([waitActive('old'), waitActive('alt')]);
  record('equivalence_rules_vs_quoted_rules', await compare('rules', 'old', 'quoted', 'alt', accounts()));
  stopService('alt');
};

/** The candidate split into named streams: accepted? the same rows and buckets as the rules? */
phases.named = async () => {
  await startService('old', oldRules());
  const v = await admin('old', '/api/admin/v1/validate', { sync_rules: named() });
  const errs = distinct(((v.body?.data ?? v.body)?.errors ?? []).map((e) => `${e.level}: ${e.message}`));
  note(`validate [named streams]: ${v.status} ${errs.length ? errs.join(' | ') : 'no errors or warnings'}`);
  await startService('alt', named());
  await Promise.all([waitActive('old'), waitActive('alt')]);
  const r = await compare('rules', 'old', 'named', 'alt', accounts());
  record('equivalence_rules_vs_named_streams', { validate: errs, ...r });
  stopService('alt');
};

phases.validate = async () => {
  // Rules (old) on `old`; the draft variants on `new` / `alt`; each also through /validate.
  await startService('old', oldRules());
  const variants = {
    'rules as on origin/main': oldRules(),
    'rules with key and plan quoted': quotedRules(),
    'tool draft as written (edition 3, fixes on)': draft(),
    'tool draft, edition 2 fixes off': fixesOff(draft()),
    'tool draft, fixes off, brackets put back': bracketed(fixesOff(draft())),
    'candidate: fixes off, brackets, aliases quoted': candidate(),
    'tool draft + versioned_bucket_ids: false': draft().replace(/^config:\n  edition: 3\n/m, 'config:\n  edition: 3\n  versioned_bucket_ids: false\n'),
    'tool draft + storage_version: 4': draft().replace(/^config:\n  edition: 3\n/m, 'config:\n  edition: 3\n  storage_version: 4\n'),
  };
  const out = {};
  for (const [label, yaml] of Object.entries(variants)) {
    const r = await admin('old', '/api/admin/v1/validate', { sync_rules: yaml });
    const d = r.body?.data ?? r.body;
    const errs = distinct((d?.errors ?? []).map((e) => `${e.level}: ${e.message}`));
    out[label] = { http: r.status, errors: errs };
    note(`validate [${label}]: ${r.status} ${errs.length ? errs.join(' | ') : 'no errors or warnings'}`);
  }
  record('validate', out);

  // The service itself, started with each file: what it logs about the config.
  const started = {};
  for (const [label, yaml, key] of [
    ['old: rules as on origin/main', oldRules(), 'sync_config'],
    ['old: rules, key and plan quoted', quotedRules(), 'sync_config'],
    ['new: tool draft, fixes off (sync_config:)', fixesOff(draft()), 'sync_config'],
    ['new: candidate (sync_config:)', candidate(), 'sync_config'],
    ['new: candidate under the deprecated sync_rules: key', candidate(), 'sync_rules'],
  ]) {
    const svc = label.startsWith('old') ? 'old' : 'new';
    await startService(svc, yaml, { key });
    const d = await waitActive(svc);
    const lines = distinct(logLines(svc, /warn|error|Sync config warning|PSYNC_/i));
    started[label] = {
      active_errors: distinct((d.active_sync_rules?.errors ?? []).map((e) => `${e.level}: ${e.message}`)),
      log_warnings_and_errors: lines,
    };
    saveLogs(svc, `validate-${label.replace(/\W+/g, '-')}`);
    note(`started [${label}]: ${JSON.stringify(started[label])}`);
  }
  record('started', started);
  // storage_version 4 on Postgres storage, as the running service sees it.
  await startService('alt', draft().replace(/^config:\n  edition: 3\n/m, 'config:\n  edition: 3\n  storage_version: 4\n'));
  await sleep(8000);
  const alt = logLines('alt', /error|S1005|storage version/i).slice(0, 6);
  record('storage_version_4_on_postgres', alt);
  note(`storage_version 4 on Postgres storage: ${JSON.stringify(alt)}`);
  saveLogs('alt', 'validate-storage-version-4');
  stopService('alt');
};

async function compare(labelA, svcA, labelB, svcB, accs) {
  const rows = [];
  const samples = {};
  for (const [who, uid] of Object.entries(accs)) {
    const a = await syncOnce(svcA, uid);
    const b = await syncOnce(svcB, uid);
    if (a.status !== 200 || b.status !== 200) {
      rows.push({ who, [labelA]: a.status + ' ' + (a.error ?? '').slice(0, 200), [labelB]: b.status + ' ' + (b.error ?? '').slice(0, 200) });
      continue;
    }
    const ha = holdings(a);
    const hb = holdings(b);
    const tables = [...new Set([...Object.keys(ha), ...Object.keys(hb)])].sort();
    const diffs = [];
    let rowsA = 0;
    let rowsB = 0;
    for (const t of tables) {
      const ia = ha[t] ?? {};
      const ib = hb[t] ?? {};
      rowsA += Object.keys(ia).length;
      rowsB += Object.keys(ib).length;
      const onlyA = Object.keys(ia).filter((k) => !ib[k]);
      const onlyB = Object.keys(ib).filter((k) => !ia[k]);
      const changed = Object.keys(ia).filter((k) => ib[k] && [...ia[k]].sort().join('\n') !== [...ib[k]].sort().join('\n'));
      if (onlyA.length || onlyB.length || changed.length) {
        diffs.push({ table: t, [`only_${labelA}`]: onlyA.length, [`only_${labelB}`]: onlyB.length, data_differs: changed.length });
        if (changed.length && !samples[t]) samples[t] = { id: changed[0], [labelA]: [...ia[changed[0]]], [labelB]: [...ib[changed[0]]] };
        if (onlyB.length && !samples[`${t} (only ${labelB})`]) samples[`${t} (only ${labelB})`] = { id: onlyB[0], row: [...ib[onlyB[0]]][0] };
      }
    }
    const firstData = (s, p) => s.events.find((e) => e.kind === 'partial' && e.priority === p)?.at ?? null;
    rows.push({
      who,
      tables: tables.length,
      [`rows_${labelA}`]: rowsA,
      [`rows_${labelB}`]: rowsB,
      [`ops_${labelA}`]: a.ops.length,
      [`ops_${labelB}`]: b.ops.length,
      [`buckets_${labelA}`]: a.checkpoint.buckets.length,
      [`buckets_${labelB}`]: b.checkpoint.buckets.length,
      [`buckets_by_priority_${labelA}`]: bucketPriorities(a),
      [`buckets_by_priority_${labelB}`]: bucketPriorities(b),
      [`order_${labelA}`]: order(a),
      [`order_${labelB}`]: order(b),
      [`ms_${labelA}`]: a.ms,
      [`ms_${labelB}`]: b.ms,
      differences: diffs,
    });
    note(`${who}: ${rowsA} vs ${rowsB} rows, buckets ${a.checkpoint.buckets.length} vs ${b.checkpoint.buckets.length}, ${diffs.length ? 'DIFF ' + JSON.stringify(diffs) : 'equal'}`);
  }
  return { rows, samples };
}

/** The order of the stream's lines, folded: which priority's data came before its partial complete. */
function order(s) {
  const out = [];
  for (const e of s.events) {
    const label = e.kind === 'partial' ? `partial(p${e.priority})` : e.kind === 'data' ? 'data' : e.kind;
    if (out[out.length - 1] !== label) out.push(label);
  }
  return out.join(' > ');
}

phases.equiv = async () => {
  await startService('old', oldRules());
  await startService('new', fixesOff(draft()));
  await Promise.all([waitActive('old'), waitActive('new')]);
  const accs = accounts();
  const r1 = await compare('rules', 'old', 'draft', 'new', accs);
  record('equivalence_rules_vs_tool_draft_fixes_off', r1);
  // Only the brackets put back: the leak goes, the cross join stays.
  await startService('alt', bracketed(aliasQuoted(fixesOff(draft()))));
  await waitActive('alt');
  record('equivalence_rules_vs_draft_bracketed', await compare('rules', 'old', 'bracketed', 'alt', accs));
  // The candidate: the two parameter queries as two queries.
  await startService('alt', candidate());
  await waitActive('alt');
  const r2 = await compare('rules', 'old', 'candidate', 'alt', accs);
  record('equivalence_rules_vs_candidate', r2);
  stopService('alt');
};

phases.values = async () => {
  // Same database, same rows: the raw row text old vs new (fixes off) vs alt (fixes on).
  await startService('old', oldRules());
  await startService('new', candidate());
  await startService('alt', bracketed(aliasQuoted(draft())));
  await Promise.all([waitActive('old'), waitActive('new'), waitActive('alt')]);
  const admin_ = accounts()['admin (amira, triage + admin)'];
  const [a, b, c] = [await syncOnce('old', admin_), await syncOnce('new', admin_), await syncOnce('alt', admin_)];
  const [ha, hb, hc] = [holdings(a), holdings(b), holdings(c)];
  const summary = {};
  const samples = {};
  for (const t of Object.keys(ha).sort()) {
    let same = 0;
    let diffOff = 0;
    let diffOn = 0;
    const cols = new Set();
    for (const id of Object.keys(ha[t])) {
      const va = [...ha[t][id]][0];
      const vb = hb[t]?.[id] ? [...hb[t][id]][0] : null;
      const vc = hc[t]?.[id] ? [...hc[t][id]][0] : null;
      if (va === vb) same++;
      else diffOff++;
      if (vc !== null && va !== vc) {
        diffOn++;
        const ja = JSON.parse(va);
        const jc = JSON.parse(vc);
        for (const k of Object.keys(ja)) if (JSON.stringify(ja[k]) !== JSON.stringify(jc[k])) {
          cols.add(k);
          samples[`${t}.${k}`] ??= { rules: ja[k], edition3_fixes_on: jc[k], edition3_fixes_off: vb ? JSON.parse(vb)[k] : null };
        }
      }
    }
    summary[t] = { rows: Object.keys(ha[t]).length, byte_equal_fixes_off: same, differ_fixes_off: diffOff, differ_fixes_on: diffOn, columns_changed_fixes_on: [...cols] };
  }
  // A look at each kind of value, as the rules send them.
  const zoe = Object.entries(ha.patients ?? {}).find(([, v]) => [...v][0].includes('Zo'));
  record('values', { summary, samples, zoe_rules: zoe && JSON.parse([...zoe[1]][0]), zoe_fixes_on: zoe && hc.patients?.[zoe[0]] && JSON.parse([...hc.patients[zoe[0]]][0]) });
  note(`values: ${JSON.stringify(summary).slice(0, 1500)}`);
  stopService('alt');
};

// ---------------------------------------------------------------- item 5: shapes

function probeTables() {
  psql(`create table if not exists pss_probe (id uuid primary key, a text, b text, c text);
        create table if not exists pss_probe2 (id uuid primary key, a text, b text, c text);
        grant select on pss_probe, pss_probe2 to pss_repl;
        insert into pss_probe values ('11111111-1111-4111-8111-111111111111', 'a1', 'b1', 'c1') on conflict (id) do update set a = 'a1', b = 'b1', c = 'c1';
        insert into pss_probe2 values ('22222222-2222-4222-8222-222222222222', 'a1', 'b1', 'c1') on conflict (id) do update set a = 'a1', b = 'b1', c = 'c1';`);
}

function sdk(name, mode, extra = {}) {
  const dir = join(RUN, 'client');
  mkdirSync(dir, { recursive: true });
  const r = sh(process.execPath, ['check.mjs'], {
    cwd: join(HERE, 'client'),
    env: { ...process.env, MODE: mode, PS_URL: `http://127.0.0.1:${PORTS[name]}`, PS_TOKEN: token(extra.sub ?? 'pss-sdk-user'), PS_DB_DIR: dir, PG_URL: PG, ...extra },
  });
  const line = r.out.trim().split('\n').filter((l) => l.startsWith('{')).pop();
  try {
    return JSON.parse(line);
  } catch {
    return { error: r.out.slice(-800) };
  }
}

const STREAMS_HEAD = 'config:\n  edition: 3\n  timestamps_iso8601: false\n  custom_postgres_types: false\n  fixed_json_extract: false\nstreams:\n';

phases.shapes = async () => {
  // Fresh client databases: a file left from an earlier run already holds the queued row.
  rmSync(join(RUN, 'client'), { recursive: true, force: true });
  probeTables();
  const out = {};
  // 5e. A row reached by several queries with different column lists, under streams.
  const layouts = {
    'one stream, two queries each (pss_probe narrow first, pss_probe2 wide first)':
      STREAMS_HEAD +
      `  s:\n    auto_subscribe: true\n    queries:\n      - SELECT id, a FROM pss_probe\n      - SELECT id, a, b, c FROM pss_probe\n      - SELECT id, a, b, c FROM pss_probe2\n      - SELECT id, a FROM pss_probe2\n`,
    'two streams each (narrow stream first for pss_probe, wide first for pss_probe2)':
      STREAMS_HEAD +
      `  n1:\n    auto_subscribe: true\n    query: SELECT id, a FROM pss_probe\n  w1:\n    auto_subscribe: true\n    query: SELECT id, a, b, c FROM pss_probe\n  w2:\n    auto_subscribe: true\n    query: SELECT id, a, b, c FROM pss_probe2\n  n2:\n    auto_subscribe: true\n    query: SELECT id, a FROM pss_probe2\n`,
    'the same as Sync Rules, two bucket definitions (for comparison)':
      `bucket_definitions:\n  n1:\n    data:\n      - SELECT id, a FROM pss_probe\n      - SELECT id, a, b, c FROM pss_probe2\n  w1:\n    data:\n      - SELECT id, a, b, c FROM pss_probe\n      - SELECT id, a FROM pss_probe2\n`,
  };
  for (const [label, yaml] of Object.entries(layouts)) {
    probeTables();
    const v = await admin('old', '/api/admin/v1/validate', { sync_rules: yaml }).catch(async () => {
      await startService('old', oldRules());
      return admin('old', '/api/admin/v1/validate', { sync_rules: yaml });
    });
    await startService('alt', yaml);
    await waitActive('alt');
    const raw = await syncOnce('alt', 'pss-sdk-user');
    const rawOps = raw.ops.map((o) => `${o.bucket.replace(/^\d+#/, '')} ${o.object_type} ${o.subkey ? `subkey=${o.subkey} ` : ''}${o.data}`);
    const first = sdk('alt', 'rows', { PS_DB_FILE: `shape-${Object.keys(out).length}-a.db` });
    psql(`update pss_probe set a = 'a2'; update pss_probe2 set a = 'a2';`);
    await sleep(3000);
    const after = sdk('alt', 'rows', { PS_DB_FILE: `shape-${Object.keys(out).length}-a.db` });
    out[label] = {
      validate: distinct(((v.body?.data ?? v.body)?.errors ?? []).map((e) => `${e.level}: ${e.message}`)),
      raw_ops: rawOps,
      client_rows_first_sync: first.rows ?? first,
      client_rows_after_an_update: after.rows ?? after,
    };
    note(`shape [${label}]: ${JSON.stringify(out[label])}`);
  }
  record('shape_column_lists', out);

  // Queued writes on a phone that is offline across the switch (rules → streams).
  probeTables();
  const rules = `bucket_definitions:\n  probe:\n    data:\n      - SELECT id, a, b, c FROM pss_probe\n`;
  const streams = STREAMS_HEAD + `  probe:\n    auto_subscribe: true\n    query: SELECT id, a, b, c FROM pss_probe\n`;
  await startService('alt', rules);
  await waitActive('alt');
  const row = '33333333-3333-4333-8333-333333333333';
  psql(`delete from pss_probe where id = '${row}'`);
  const wrote = sdk('alt', 'write', { PS_DB_FILE: 'queued.db', PS_ROW: row });
  await startService('alt', streams);
  await waitActive('alt');
  psql(`insert into pss_probe values ('44444444-4444-4444-8444-444444444444', 'server row added during the switch', null, null) on conflict do nothing`);
  const resumed = sdk('alt', 'resume', { PS_DB_FILE: 'queued.db', PS_ROW: row });
  record('queued_write_across_switch', { wrote, resumed });
  note(`queued write across the switch: ${JSON.stringify({ wrote, resumed })}`);

  // 5f. The 100-buckets-per-stream limit: a compile-time count of bucket shapes per stream.
  const probeStream = (n) =>
    STREAMS_HEAD +
    `  many:\n    auto_subscribe: true\n    queries:\n` +
    Array.from({ length: n }, (_, i) => `      - SELECT id, a FROM pss_probe WHERE a = auth.parameter('k${i}')\n`).join('');
  const limit = {};
  for (const n of [100, 101]) {
    const r = await admin('old', '/api/admin/v1/validate', { sync_rules: probeStream(n) });
    limit[`${n} differently-parametered queries in one stream`] = distinct(((r.body?.data ?? r.body)?.errors ?? []).map((e) => `${e.level}: ${e.message}`));
  }
  // Headroom of the candidate's streams: add probe queries to each until the service refuses.
  const cand = candidate();
  for (const stream of ['migrated_to_streams_prio_1', 'migrated_to_streams_prio_2', 'migrated_to_streams_prio_3']) {
    let lo = 0;
    let hi = 101;
    while (lo < hi) {
      const k = Math.floor((lo + hi) / 2);
      const extra = Array.from({ length: k }, (_, i) => `      - SELECT id, a FROM pss_probe WHERE a = auth.parameter('k${i}')`).join('\n');
      const yaml = cand.replace(new RegExp(`(  ${stream}:\\n[\\s\\S]*?    queries:\\n)`), `$1${extra}${k ? '\n' : ''}`);
      const r = await admin('old', '/api/admin/v1/validate', { sync_rules: yaml });
      const refused = ((r.body?.data ?? r.body)?.errors ?? []).some((e) => /too many buckets/i.test(e.message));
      if (refused) hi = k;
      else lo = k + 1;
    }
    // lo = the fewest probe queries that get refused; each probe adds one bucket shape.
    limit[`${stream}: bucket shapes in the candidate (101 - probes needed to be refused)`] = 101 - lo;
  }
  record('buckets_per_stream_limit', limit);
  note(`100-bucket limit: ${JSON.stringify(limit)}`);
  stopService('alt');
};

// ---------------------------------------------------------------- item 5: the two 1,000 limits

phases.limits = async () => {
  const accs = accounts();
  const heavy = accs['heaviest clinician (youssef, 1,100+ charts)'];
  const amira = accs['admin (amira, triage + admin)'];
  const out = {};
  for (const [label, yaml] of [
    ['rules', oldRules()],
    ['candidate', candidate()],
  ]) {
    for (const limits of [null, 5000]) {
      await startService('alt', yaml, { limits });
      await waitActive('alt');
      const h = await syncOnce('alt', heavy);
      const a = await syncOnce('alt', amira);
      const key = `${label}, limits ${limits ?? 'unset (service default 1000)'}`;
      out[key] = {
        heavy: h.status === 200 ? `200, ${h.checkpoint.buckets.length} buckets` : `${h.status} ${h.error}`,
        admin: a.status === 200 ? `200, ${a.checkpoint.buckets.length} buckets` : `${a.status} ${a.error}`,
        log: distinct(logLines('alt', /too many|limit|S2305|parameter query results/i)).slice(0, 4),
      };
      note(`limits [${key}]: ${JSON.stringify(out[key])}`);
    }
  }
  record('per_connection_limits', out);
  stopService('alt');
};

// ---------------------------------------------------------------- item 6: the switch

/** A phone-like client: keeps its positions, reconnects after a drop, logs what arrives. */
function liveClient(name, userId, label, log, stop) {
  const st = { positions: {}, version: null, opsThisCheckpoint: 0 };
  (async () => {
    while (!stop.done) {
      const t0 = Date.now();
      try {
        const ctrl = new AbortController();
        stop.aborts.push(ctrl);
        const res = await fetch(`http://127.0.0.1:${PORTS[name]}/sync/stream`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token(userId)}` },
          body: JSON.stringify({ buckets: Object.entries(st.positions).map(([n, after]) => ({ name: n, after })), include_checksum: true, raw_data: true, client_id: `pss-${label}` }),
          signal: ctrl.signal,
        });
        if (res.status !== 200) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
        log.push({ t: Date.now(), who: label, kind: 'connected' });
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        let pending = { ...st.positions };
        let buckets = null;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) throw new Error('stream ended');
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!line) continue;
            const msg = JSON.parse(line);
            if (msg.checkpoint) {
              buckets = new Set(msg.checkpoint.buckets.map((b) => b.bucket));
              const v = [...buckets][0]?.split('#')[0] ?? null;
              if (v !== st.version) log.push({ t: Date.now(), who: label, kind: 'version', from: st.version, to: v, buckets: buckets.size, sample: [...buckets][0] });
              st.version = v;
            } else if (msg.checkpoint_diff) {
              buckets ??= new Set(Object.keys(pending));
              for (const b of msg.checkpoint_diff.updated_buckets ?? []) buckets.add(b.bucket);
              for (const b of msg.checkpoint_diff.removed_buckets ?? []) buckets.delete(b);
            } else if (msg.data) {
              const ops = msg.data.data;
              st.opsThisCheckpoint += ops.length;
              for (const op of ops) {
                pending[msg.data.bucket] = op.op_id;
                if (op.object_type === 'patients' && op.data?.includes('pss-stamp-')) {
                  const stamp = /pss-stamp-(\d+)/.exec(op.data)?.[1];
                  log.push({ t: Date.now(), who: label, kind: 'stamp', stamp: Number(stamp) });
                }
              }
            } else if (msg.checkpoint_complete) {
              st.positions = Object.fromEntries(Object.entries(pending).filter(([b]) => !buckets || buckets.has(b)));
              for (const b of buckets ?? []) if (!(b in st.positions)) st.positions[b] = msg.checkpoint_complete.last_op_id;
              log.push({ t: Date.now(), who: label, kind: 'complete', ops: st.opsThisCheckpoint, version: st.version });
              st.opsThisCheckpoint = 0;
            }
          }
        }
      } catch (e) {
        if (stop.done) break;
        log.push({ t: Date.now(), who: label, kind: 'error', msg: String(e.message ?? e).slice(0, 160) });
        await sleep(Math.max(0, 1000 - (Date.now() - t0)));
      }
    }
  })();
  return st;
}

function buildProdImage(tag, rulesYaml) {
  const ctx = join(RUN, `prod-${tag}`);
  sh('rm', ['-rf', ctx]);
  sh('cp', ['-R', join(ROOT, 'apps/powersync-server'), ctx]);
  writeFileSync(join(ctx, 'config/sync-rules.yaml'), rulesYaml);
  const r = sh('docker', ['build', '-q', '-t', `pss-prod:${tag}`, ctx]);
  if (r.code !== 0) throw new Error(`docker build pss-prod:${tag}: ${r.out.slice(-1500)}`);
}

async function deployProd(tag, log) {
  log.push({ t: Date.now(), who: 'deploy', kind: `deploy ${tag} begins` });
  const r = sh('docker', ['compose', '--profile', 'prod', 'up', '-d', '--force-recreate', '--no-deps', 'prod'], { env: { ...process.env, PSS_PROD_IMAGE: `pss-prod:${tag}` } });
  if (r.code !== 0) throw new Error(r.out);
  log.push({ t: Date.now(), who: 'deploy', kind: `container ${tag} started` });
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${PORTS.prod}/probes/liveness`)).ok) break;
    } catch {}
    await sleep(500);
  }
  log.push({ t: Date.now(), who: 'deploy', kind: `liveness ${tag}` });
}

phases.switch = async () => {
  // PSS_BULK=n adds n vital-sign rows to the Spine charts first, so reprocessing takes long
  // enough to watch (the seeded database alone reprocesses in about a second).
  const bulk = Number(process.env.PSS_BULK ?? 0);
  if (bulk > 0) {
    psql(`insert into patient_observations (patient_id, category, code_system, code, text, value_num, unit, effective_at)
          select p.id, 'vital_signs', 'http://loinc.org', '8867-4', 'Heart rate', 60 + (g % 40), '/min', now() - (g || ' minutes')::interval
            from generate_series(1, ${bulk}) g
            join lateral (select id from patients where last_name like 'Heavy %' order by id offset (g % 1000) limit 1) p on true`);
  }
  const rowCount = psql(`select count(*) from patient_observations`);
  buildProdImage('rules', oldRules());
  buildProdImage('streams', candidate());
  sh('docker', ['compose', '--profile', 'prod', 'rm', '-s', '-f', 'prod']);
  psql(`select pg_drop_replication_slot(slot_name) from pg_replication_slots where not active`);
  psql(`drop database if exists pss_st_prod with (force)`, 'postgres');
  psql(`create database pss_st_prod owner pss_repl`, 'postgres');
  const accs = accounts();
  const log = [];
  const stop = { done: false, aborts: [] };
  await deployProd('rules', log);
  // Wait until the rules serve (a first full sync for the admin).
  for (let i = 0; i < 240; i++) {
    const s = await syncOnce('prod', accs['admin (amira, triage + admin)'], { timeoutMs: 20_000 }).catch(() => null);
    if (s?.status === 200 && s.checkpoint) break;
    await sleep(1000);
  }
  const clients = {
    admin: liveClient('prod', accs['admin (amira, triage + admin)'], 'admin', log, stop),
    heavy: liveClient('prod', accs['heaviest clinician (youssef, 1,100+ charts)'], 'heavy', log, stop),
  };
  // A write every second that the admin's phone receives (a patient's dashboard note).
  const target = psql(`select id from patients where demo_space is null order by created_at limit 1`);
  let stamp = 0;
  const writes = [];
  const writer = setInterval(() => {
    stamp += 1;
    writes.push({ stamp, t: Date.now() });
    try {
      psql(`update patients set dashboard_notes = 'pss-stamp-${stamp}' where id = '${target}'`);
    } catch {}
  }, 1000);
  await sleep(15_000);
  const waitVersionChange = async (from, timeoutMs) => {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      if (clients.admin.version && clients.admin.version !== from && clients.heavy.version && clients.heavy.version !== from) return true;
      await sleep(500);
    }
    return false;
  };
  const v1 = clients.admin.version;
  await deployProd('streams', log);
  const switched = await waitVersionChange(v1, 600_000);
  await sleep(15_000);
  const v2 = clients.admin.version;
  await deployProd('rules', log);
  const rolledBack = await waitVersionChange(v2, 600_000);
  await sleep(15_000);
  clearInterval(writer);
  stop.done = true;
  for (const c of stop.aborts) c.abort();
  saveLogs('prod', 'switch-prod-container');
  const prodLog = logLines('prod', /Activated|processing|replicat|Sync config|snapshot|PSYNC_|lock/i).slice(-40);
  // Fold the log into a timeline relative to the first deploy.
  const t0 = log.find((e) => e.kind === 'deploy streams begins')?.t ?? log[0].t;
  const timeline = log.filter((e) => e.kind !== 'stamp').map((e) => ({ s: +((e.t - t0) / 1000).toFixed(1), ...e, t: undefined }));
  const delivered = log.filter((e) => e.kind === 'stamp' && e.who === 'admin');
  const latency = writes.map((w) => {
    const d = delivered.find((e) => e.stamp === w.stamp);
    return { s: +((w.t - t0) / 1000).toFixed(1), stamp: w.stamp, delivered_after_s: d ? +((d.t - w.t) / 1000).toFixed(1) : null };
  });
  record(bulk > 0 ? 'switch_bulk' : 'switch', { patient_observations_rows: rowCount, switched, rolledBack, versions: { before: v1, after_switch: v2, after_rollback: clients.admin.version }, timeline, write_latency: latency, prod_log_tail: prodLog });
  note(`switch: ${JSON.stringify({ switched, rolledBack, v1, v2, back: clients.admin.version })}`);
  for (const e of timeline.filter((x) => x.kind !== 'complete' || x.ops >= 10)) note(`  ${e.s}s ${e.who} ${e.kind} ${e.ops ?? ''} ${e.from ?? ''}${e.to ? '->' + e.to : ''} ${e.buckets ?? ''} ${e.msg ?? ''}`);
};

// ---------------------------------------------------------------- items 7 and 8: storage, Rust

function memOf(names) {
  const r = sh('docker', ['stats', '--no-stream', '--format', '{{.Name}} {{.MemUsage}}', ...names]);
  return r.out.trim().split('\n');
}

phases.storage = async () => {
  const out = {};
  // What the Postgres bucket storage says about itself.
  await startService('new', candidate());
  await waitActive('new');
  out.postgres_storage_rows = psql(`select id, state, storage_version from powersync.sync_rules order by id`, 'pss_st_new').split('\n');
  out.postgres_default = 'PostgresBucketStorageFactory: storageVersion ?? default_storage_version ?? STORAGE_VERSION_2; >= 4 throws PSYNC_S1005';

  // MongoDB storage with storage_version 4, the Rust addon loaded and rust_evaluation forced.
  sh('docker', ['compose', '--profile', 'mongo', 'up', '-d', 'mongo']);
  // A fresh volume: wait for mongod, start the one-member replica set, wait until it is primary.
  // (Match the whole output: an error message with "127.0.0.1" in it once passed for "1".)
  for (let i = 0; i < 90; i++) {
    const r = sh('docker', ['exec', 'pss-mongo', 'mongosh', '--quiet', '--eval', "try { rs.status().ok } catch (e) { rs.initiate({_id:'rs0',members:[{_id:0,host:'pss-mongo:27017'}]}).ok }"]);
    if (r.out.trim() === '1') break;
    await sleep(1000);
  }
  for (let i = 0; i < 90; i++) {
    const r = sh('docker', ['exec', 'pss-mongo', 'mongosh', '--quiet', '--eval', 'db.hello().isWritablePrimary']);
    if (r.out.trim() === 'true') break;
    await sleep(1000);
  }
  await sleep(2000);
  sh('docker', ['exec', 'pss-mongo', 'mongosh', '--quiet', '--eval', "['pss_js','pss_rustforced','pss_rust'].forEach((d) => db.getSiblingDB(d).dropDatabase())"]);
  const mongoFiles = () => sh('docker', ['exec', 'pss-mongo', 'sh', '-c', 'echo "ulimit $(ulimit -n), files $(ls /data/db | wc -l), collections $(ls /data/db | grep -c ^collection-), indexes $(ls /data/db | grep -c ^index-)"']).out.trim();
  out.mongo_files_at_start = mongoFiles();
  const v4 = candidate().replace(/^config:\n  edition: 3\n/m, 'config:\n  edition: 3\n  storage_version: 4\n');
  const accs = accounts();
  for (const [label, evaluation, mongoDb] of [
    ['mongo, storage v4, JavaScript evaluator', null, 'pss_js'],
    ['mongo, storage v4, Rust evaluator forced (fresh storage)', 'force', 'pss_rustforced'],
  ]) {
    const t0 = Date.now();
    await startService('rust', v4, { storage: 'mongodb', mongoDb, extra: evaluation ? `  rust_evaluation: ${evaluation}\n` : '' });
    let d;
    try {
      d = await waitActive('rust', evaluation ? 90_000 : 600_000);
    } catch (e) {
      out[label] = { error: String(e).slice(0, 1500), log: distinct(logLines('rust')).slice(-10) };
      note(`${label}: ${JSON.stringify(out[label])}`);
      continue;
    }
    const ms = Date.now() - t0;
    const a = await syncOnce('rust', accs['admin (amira, triage + admin)']);
    const h = await syncOnce('rust', accs['heaviest clinician (youssef, 1,100+ charts)']);
    const sub = Object.fromEntries(Object.entries(accs).filter(([k]) => /amira|youssef|sara|james|visitor A/.test(k)));
    const cmp = await compare('pg_storage', 'new', 'mongo_v4', 'rust', sub);
    out[label] = {
      ready_after_s: ms / 1000,
      active_errors: distinct((d.active_sync_rules?.errors ?? []).map((e) => `${e.level}: ${e.message}`)),
      admin_ops: a.ops?.length,
      heavy_buckets: h.checkpoint?.buckets.length,
      same_rows_as_postgres_storage: cmp.rows.map((r) => `${r.who}: ${r.differences?.length ? JSON.stringify(r.differences) : 'equal'}`),
      memory: memOf(['pss-rust', 'pss-mongo', 'pss-new', 'pss-pg']),
      log: distinct(logLines('rust', /rust|Rust|storage|incremental|warn|error/i)).slice(-8),
      after_a_write: (psql(`update patients set dashboard_notes = 'pss-rust-probe' where id = (select id from patients order by id limit 1)`), await sleep(4000), distinct(logLines('rust', /S1006|error|Rust/i)).slice(-4)),
      mongo_sync_rules: sh('docker', ['exec', 'pss-mongo', 'mongosh', '--quiet', mongoDb, '--eval', 'JSON.stringify(db.sync_rules.find({}, {_id:1, state:1, storage_version:1}).toArray())']).out.trim(),
    };
    note(`${label}: ${JSON.stringify(out[label])}`);
    saveLogs('rust', `storage-${label.replace(/\W+/g, '-')}`);
  }

  // Incremental reprocessing on storage v4: add one stream, restart, resume a client.
  await startService('rust', v4, { storage: 'mongodb', mongoDb: 'pss_js' });
  await waitActive('rust', 600_000);
  const resumeFrom = await syncOnce('rust', accs['admin (amira, triage + admin)']);
  const positions = (resumeFrom.checkpoint?.buckets ?? []).map((b) => ({ name: b.bucket, after: resumeFrom.checkpoint.last_op_id }));
  const v4plus = v4 + `  pss_extra:\n    auto_subscribe: true\n    query: SELECT id, a FROM pss_probe\n`;
  probeTables();
  const t1 = Date.now();
  await startService('rust', v4plus, { storage: 'mongodb', mongoDb: 'pss_js' });
  await waitActive('rust', 600_000);
  const resumed = await syncOnce('rust', accs['admin (amira, triage + admin)'], { buckets: positions });
  out['streams change on storage v4 (one stream added)'] = {
    ready_after_s: (Date.now() - t1) / 1000,
    ops_full_sync_before: resumeFrom.ops?.length,
    ops_for_a_resumed_client_after: resumed.ops?.length,
    buckets_before_sample: (resumeFrom.checkpoint?.buckets ?? []).slice(0, 2).map((b) => b.bucket),
    buckets_after_sample: (resumed.checkpoint?.buckets ?? []).slice(0, 2).map((b) => b.bucket),
    log: distinct(logLines('rust', /incremental|reprocess|compatib|Activated/i)).slice(-6),
  };
  out['streams change on storage v4 (one stream added)'].mongo_files = mongoFiles();
  note(`v4 change: ${JSON.stringify(out['streams change on storage v4 (one stream added)'])}`);
  // The same change on Postgres storage (v2), for comparison.
  const pgBefore = await syncOnce('new', accs['admin (amira, triage + admin)']);
  const pgPositions = (pgBefore.checkpoint?.buckets ?? []).map((b) => ({ name: b.bucket, after: pgBefore.checkpoint.last_op_id }));
  const t2 = Date.now();
  await startService('new', candidate() + `  pss_extra:\n    auto_subscribe: true\n    query: SELECT id, a FROM pss_probe\n`);
  await waitActive('new');
  const pgAfter = await syncOnce('new', accs['admin (amira, triage + admin)'], { buckets: pgPositions });
  out['streams change on Postgres storage v2 (one stream added)'] = {
    ready_after_s: (Date.now() - t2) / 1000,
    ops_full_sync_before: pgBefore.ops?.length,
    ops_for_a_resumed_client_after: pgAfter.ops?.length,
    buckets_after_sample: (pgAfter.checkpoint?.buckets ?? []).slice(0, 2).map((b) => b.bucket),
  };
  note(`pg change: ${JSON.stringify(out['streams change on Postgres storage v2 (one stream added)'])}`);
  // The Rust addon on the Postgres storage (the image's own entrypoint): does anything change?
  await startService('rust', candidate());
  await waitActive('rust');
  out['rust addon loaded, Postgres storage'] = { log: distinct(logLines('rust', /rust|Rust/i)).slice(0, 5), memory: memOf(['pss-rust', 'pss-new']) };
  record('storage', out);
  stopService('rust');
  sh('docker', ['compose', '--profile', 'mongo', 'rm', '-s', '-f', 'mongo']);
};

const phaseNames = process.argv.slice(2);
for (const p of phaseNames.length ? phaseNames : ['validate', 'equiv', 'values', 'shapes', 'limits', 'switch', 'storage']) {
  if (!phases[p]) {
    note(`(phase ${p} is in another file or unknown)`);
    continue;
  }
  note(`== phase ${p}`);
  await phases[p]();
}
