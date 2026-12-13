// Resets the test OpenEMR for phase-3.ts and seeds it again (made-up data only):
//   local:  reset.sh + up.sh (the README's procedure), then the same self-signed certificate as
//           before is put back into the new container, so a Firstline dev server started with
//           NODE_EXTRA_CA_CERTS=scripts/openemr-test/.tls/server.cert.pem keeps trusting it.
//           The first run saves the running container's pair to .tls/ (gitignored).
//   remote: remote-down.sh + remote-up.sh (P0-F's runbook; TEST_ENV_FILE = harness config).
// Then register-clients.ts (the Phase 0 clients the checks read OpenEMR with) and seed.ts, run
// with this process's environment (remote-run.sh points them at the test server).
//
// A line with the time goes to OPENEMR_RESET_LOG (when set) before anything is reset, so other
// users of the shared local OpenEMR can see why their clients stopped working.
//
//   bun scripts/openemr-test/p3-reset.ts local|remote     (phase-3.ts calls resetTestOpenEmr)

import { spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, DIR } from './lib';

export const TLS_DIR = join(DIR, '.tls');
export const TLS_CERT = join(TLS_DIR, 'server.cert.pem');
const TLS_KEY = join(TLS_DIR, 'server.key.pem');
const IN_CONTAINER = { cert: '/etc/ssl/certs/selfsigned.cert.pem', key: '/etc/ssl/private/selfsigned.key.pem' };

type Log = (line: string) => void;

function run(cmd: string, args: string[], log: Log, what: string, env: NodeJS.ProcessEnv = process.env): string {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 32 * 1024 * 1024 });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  if (r.status !== 0) {
    throw new Error(`${what} failed (exit ${r.status}): ${out.split('\n').slice(-3).join(' | ')}`);
  }
  const last = out.split('\n').filter(Boolean).slice(-1)[0];
  if (last) log(`      ${what}: ${last}`);
  return r.stdout ?? '';
}

function openemrContainer(): string | null {
  const r = spawnSync('docker', ['ps', '-q', '--filter', 'label=com.docker.compose.project=fl-openemr-test', '--filter', 'label=com.docker.compose.service=openemr'], { encoding: 'utf8' });
  return r.status === 0 && r.stdout.trim() ? r.stdout.trim().split('\n')[0] : null;
}

/** Saves the running local container's certificate and key to .tls/ (once). */
export function keepLocalCertificate(log: Log): void {
  if (existsSync(TLS_CERT) && existsSync(TLS_KEY)) return;
  const c = openemrContainer();
  if (!c) return;
  mkdirSync(TLS_DIR, { recursive: true, mode: 0o700 });
  const cert = spawnSync('docker', ['exec', c, 'cat', IN_CONTAINER.cert], { encoding: 'utf8' });
  const key = spawnSync('docker', ['exec', c, 'cat', IN_CONTAINER.key], { encoding: 'utf8' });
  if (cert.status !== 0 || key.status !== 0 || !cert.stdout.includes('BEGIN CERTIFICATE')) return;
  writeFileSync(TLS_KEY, key.stdout, { mode: 0o600 });
  writeFileSync(TLS_CERT, cert.stdout, { mode: 0o644 });
  log(`      saved the test OpenEMR's certificate to ${TLS_CERT}`);
}

async function trusted(cert: string): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/apis/default/fhir/metadata`, { tls: { ca: cert } } as RequestInit);
    await res.arrayBuffer();
    return res.ok;
  } catch {
    return false;
  }
}

/** Puts the saved pair into the new container and reloads Apache; checks it is served. */
async function restoreLocalCertificate(log: Log): Promise<void> {
  if (!existsSync(TLS_CERT) || !existsSync(TLS_KEY)) {
    keepLocalCertificate(log);
    log(`      new certificate saved to ${TLS_CERT}: phase-3.ts pastes it as the connection's own certificate authority`);
    return;
  }
  const c = openemrContainer();
  if (!c) throw new Error('the OpenEMR container is not running after up.sh');
  run('docker', ['cp', TLS_CERT, `${c}:${IN_CONTAINER.cert}`], log, 'copy certificate');
  run('docker', ['cp', TLS_KEY, `${c}:${IN_CONTAINER.key}`], log, 'copy key');
  run('docker', ['exec', c, 'sh', '-c', `chown root:root ${IN_CONTAINER.cert} ${IN_CONTAINER.key} && chmod 600 ${IN_CONTAINER.key} && httpd -k graceful`], log, 'reload Apache');
  const cert = readFileSync(TLS_CERT, 'utf8');
  for (let i = 0; i < 30; i++) {
    if (await trusted(cert)) {
      log('      OpenEMR serves the saved certificate again');
      return;
    }
    await Bun.sleep(1000); // waiting for Apache's graceful restart, polled
  }
  throw new Error('OpenEMR does not serve the saved certificate after the reload');
}

export async function resetTestOpenEmr(mode: 'local' | 'remote', log: Log = console.log): Promise<void> {
  const logFile = process.env.OPENEMR_RESET_LOG;
  if (logFile) appendFileSync(logFile, `${new Date().toISOString()} P3-E phase-3.ts resets the ${mode} test OpenEMR\n`);
  if (mode === 'local') {
    keepLocalCertificate(log);
    run('bash', [join(DIR, 'reset.sh')], log, 'reset.sh');
    run('bash', [join(DIR, 'up.sh')], log, 'up.sh');
    await restoreLocalCertificate(log);
  } else {
    run('bash', [join(DIR, 'remote-down.sh')], log, 'remote-down.sh');
    run('bash', [join(DIR, 'remote-up.sh')], log, 'remote-up.sh');
  }
  run(process.execPath, [join(DIR, 'register-clients.ts')], log, 'register-clients.ts');
  run(process.execPath, [join(DIR, 'seed.ts')], log, 'seed.ts');
  if (existsSync(TLS_CERT)) chmodSync(TLS_CERT, 0o644);
}

if (import.meta.main) {
  const mode = process.argv[2];
  if (mode !== 'local' && mode !== 'remote') {
    console.error('usage: bun scripts/openemr-test/p3-reset.ts local|remote');
    process.exit(2);
  }
  resetTestOpenEmr(mode).catch((e) => {
    console.error(`p3-reset failed: ${(e as Error).message}`);
    process.exit(1);
  });
}
