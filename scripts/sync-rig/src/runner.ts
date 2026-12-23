// scripts/sync-rig/src/runner.ts
// Runs one scenario: makes its accounts, starts its phones, plays the steps in order, lets
// everything settle and hands the end state to the invariants (src/invariants.ts).
import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeAccounts, retireAccounts, type Account, type AccountSet } from './accounts';
import type { ApiResult } from './apiOps';
import type { PhoneDriver, PhoneRead, PhoneStatus } from './driver';
import { HeadlessPhone } from './headless';
import { checkInvariants, type Violation } from './invariants';
import type { HttpLog } from './phone/net';
import type { WriteResult } from './phone/writes';
import type { ApiOp, Role, Scenario, Step, WriteOp } from './scenario';
import { WebUser } from './server';
import { syncServiceNetwork, type Stack } from './stack';

export interface JournalEntry {
  n: number;
  at: number;
  step: Step;
  /** "phone:2" or "web:admin" or "rig". */
  actor: string;
  /** The account that acted (phones: whoever was signed in). */
  userId?: string | null;
  role?: Role | null;
  op?: WriteOp | ApiOp;
  write?: WriteResult;
  api?: ApiResult;
  result?: unknown;
  error?: string;
}

export interface PhoneSlot {
  i: number;
  driver: PhoneDriver;
  /** The account signed in on it now (null: nobody). */
  role: Role | null;
  alive: boolean;
  net: { api: 'up' | 'down'; sync: 'up' | 'down' };
  foreignIds: string[];
  http: HttpLog[];
  dir: string;
}

export interface RunOptions {
  stack: Stack;
  outDir: string;
  /** Keep the run's folder (logs, phone files): always, only when it fails, or never. */
  keep?: 'always' | 'onFail' | 'never';
  /** Extra environment for the phone processes (the on-purpose breaks use it). */
  phoneEnv?: Record<string, string>;
  settleMs?: number;
  log?: (line: string) => void;
}

export interface RunResult {
  name: string;
  seed?: number;
  ok: boolean;
  violations: Violation[];
  stats: { steps: number; writes: number; applied: number; apiCalls: number; requests: number; phones: number; ms: number };
  dir: string;
}

export interface RunContext {
  scenario: Scenario;
  stack: Stack;
  set: AccountSet;
  slots: PhoneSlot[];
  web: Map<Role, WebUser>;
  journal: JournalEntry[];
  ids: Map<string, string>;
  /** A brand-new phone signed in as this account, or null when the account cannot sign in. */
  fresh: (role: Role) => Promise<PhoneDriver | null>;
  log: (line: string) => void;
  settleMs: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function unique<T>(list: readonly T[]): T[] {
  return [...new Set(list)];
}

export async function runScenario(scenario: Scenario, options: RunOptions): Promise<RunResult> {
  const t0 = Date.now();
  const { stack } = options;
  const tag = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
  const dir = join(options.outDir, `${scenario.name}-${tag}`);
  mkdirSync(dir, { recursive: true });
  const logFile = join(dir, 'run.log');
  const log = (line: string) => {
    appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`);
    options.log?.(line);
  };
  const settleMs = options.settleMs ?? 30_000;
  writeFileSync(join(dir, 'scenario.json'), JSON.stringify(scenario, null, 2));

  const roles = unique<Role>([
    'admin',
    ...scenario.phones,
    ...scenario.web,
    ...scenario.steps.flatMap((s) => (s.do === 'signIn' ? [s.as] : s.do === 'api' && s.as ? [s.as] : [])),
  ]);
  const set = await makeAccounts(stack, tag, roles);
  const account = (role: Role): Account => set.accounts[role]!;
  const users = Object.fromEntries(roles.map((r) => [r, account(r).id])) as Partial<Record<Role, string>>;
  const ctxBase = { users, specialties: set.specialties };

  const web = new Map<Role, WebUser>();
  for (const role of unique<Role>(['admin', ...scenario.web])) web.set(role, new WebUser(stack, account(role)));

  const slots: PhoneSlot[] = scenario.phones.map((role, i) => {
    const phoneDir = join(dir, `phone${i}`);
    return {
      i,
      driver: new HeadlessPhone(`phone${i}`, phoneDir, stack, options.phoneEnv),
      role,
      alive: false,
      net: { api: 'up', sync: 'up' },
      foreignIds: [],
      http: [],
      dir: phoneDir,
    };
  });

  const journal: JournalEntry[] = [];
  const ids = new Map<string, string>();
  const idFor = (symbol: string): string => {
    let id = ids.get(symbol);
    if (!id) {
      // The app's offline link codes have ids of their own shape (TelegramLinkCode.tsx).
      id = symbol.startsWith('$link') ? `link-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` : randomUUID();
      ids.set(symbol, id);
    }
    return id;
  };
  const resolve = <T,>(value: T): T => {
    if (typeof value === 'string') return (value.startsWith('$') ? idFor(value) : value) as T;
    if (Array.isArray(value)) return value.map((v) => resolve(v)) as T;
    if (value && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) out[k] = resolve(v);
      return out as T;
    }
    return value;
  };
  const specialtyName = (s: string | null | undefined) => (s === 'S1' ? set.specialties.S1 : s === 'S2' ? set.specialties.S2 : s ?? null);

  let webDown = false;
  const applyNet = async (slot: PhoneSlot) => {
    if (!slot.alive) return;
    await slot.driver.setNetwork({ api: webDown ? 'down' : slot.net.api, sync: slot.net.sync });
  };
  const drain = async (slot: PhoneSlot): Promise<PhoneRead | null> => {
    if (!slot.alive) return null;
    const read = await slot.driver.read({ tables: false });
    slot.http.push(...read.http);
    return read;
  };

  const freshPhones = new Map<Role, PhoneDriver | null>();
  const fresh = async (role: Role): Promise<PhoneDriver | null> => {
    if (freshPhones.has(role)) return freshPhones.get(role)!;
    const driver = new HeadlessPhone(`fresh-${role}`, join(dir, `fresh-${role}`), stack);
    await driver.start();
    const res = await driver.signIn(account(role));
    if (res.status !== 'ok') {
      await driver.dispose(false);
      freshPhones.set(role, null);
      return null;
    }
    freshPhones.set(role, driver);
    return driver;
  };

  /** Wait until every phone that can settle has an empty upload queue and an idle stream. */
  const settle = async (label: string): Promise<Record<number, PhoneStatus>> => {
    const deadline = Date.now() + settleMs;
    let calm = 0;
    const last: Record<number, PhoneStatus> = {};
    while (Date.now() < deadline) {
      let all = true;
      for (const slot of slots) {
        if (!slot.alive) continue;
        const st = await slot.driver.status();
        last[slot.i] = st;
        const cannot = !st.signedIn || !st.authorized || !st.dbOpen || webDown || slot.net.api === 'down' || slot.net.sync === 'down';
        if (cannot) continue;
        if (!(st.connected && st.pending === 0 && !st.uploading && !st.downloading)) all = false;
      }
      calm = all ? calm + 1 : 0;
      if (calm >= 3) break;
      await sleep(250);
    }
    if (calm < 3) log(`settle (${label}): not calm after ${settleMs} ms`);
    return last;
  };

  const violations: Violation[] = [];
  let n = 0;
  try {
    for (const role of web.keys()) await web.get(role)!.login();
    for (const slot of slots) {
      await slot.driver.start();
      slot.alive = true;
      const res = await slot.driver.signIn(account(slot.role!));
      log(`phone${slot.i} signs in as ${slot.role}: ${res.status}`);
      journal.push({ n: n++, at: Date.now(), step: { do: 'signIn', phone: slot.i, as: slot.role! }, actor: `phone:${slot.i}`, role: slot.role, userId: account(slot.role!).id, result: res });
    }

    for (const step of scenario.steps) {
      const entry: JournalEntry = { n: n++, at: Date.now(), step, actor: 'rig' };
      journal.push(entry);
      try {
        switch (step.do) {
          case 'write': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            entry.role = slot.role;
            entry.userId = slot.role ? account(slot.role).id : null;
            if (!slot.alive || !slot.role) {
              entry.result = 'skipped: the app is not running or nobody is signed in';
              break;
            }
            const op = resolve(step.op);
            if (op.kind === 'patient.create') op.specialty = specialtyName(op.specialty);
            entry.op = op;
            entry.write = await slot.driver.write(op);
            break;
          }
          case 'api': {
            const op = resolve(step.op);
            entry.op = op;
            if (step.phone !== undefined) {
              const slot = slots[step.phone];
              entry.actor = `phone:${slot.i}`;
              entry.role = slot.role;
              entry.userId = slot.role ? account(slot.role).id : null;
              if (!slot.alive || !slot.role) {
                entry.result = 'skipped: the app is not running or nobody is signed in';
                break;
              }
              entry.api = await slot.driver.api(op, ctxBase);
            } else {
              const as = step.as ?? 'admin';
              entry.actor = `web:${as}`;
              entry.role = as;
              entry.userId = account(as).id;
              if (webDown) {
                entry.result = 'skipped: the web API is down';
                break;
              }
              entry.api = await web.get(as)!.run(op, ctxBase);
            }
            // The waiting room asks the server on a timer; here, right after the approval.
            if (op.kind === 'admin.approve' || op.kind === 'admin.reapprove') {
              for (const slot of slots) if (slot.alive && slot.role === op.who) await slot.driver.refreshSession();
            }
            break;
          }
          case 'net': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            if (step.api) slot.net.api = step.api;
            if (step.sync) slot.net.sync = step.sync;
            await applyNet(slot);
            break;
          }
          case 'fault': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            if (slot.alive) await slot.driver.fault({ kind: step.kind, status: step.status, count: step.count, path: step.path });
            break;
          }
          case 'kill': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            await drain(slot);
            await slot.driver.kill();
            slot.alive = false;
            break;
          }
          case 'restart': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            if (slot.alive) break;
            slot.net = { api: 'up', sync: 'up' };
            entry.result = await slot.driver.start();
            slot.alive = true;
            await applyNet(slot);
            break;
          }
          case 'signOut': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            entry.role = slot.role;
            if (!slot.alive || !slot.role) break;
            const res = await slot.driver.signOut({ remove: step.remove, unsent: step.unsent });
            entry.result = res;
            if (res.status === 'ok') slot.role = null;
            break;
          }
          case 'signIn': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            if (!slot.alive) break;
            // Someone still signed in (the sign-out was cancelled): nothing to do.
            const st = await slot.driver.status();
            if (st.signedIn) {
              entry.result = 'skipped: someone is still signed in';
              break;
            }
            const res = await slot.driver.signIn(account(step.as), step.unsent);
            entry.result = res;
            entry.role = step.as;
            entry.userId = account(step.as).id;
            if (res.status === 'ok' || res.status === 'pending') slot.role = step.as;
            break;
          }
          case 'queueForeign': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            if (!slot.alive) break;
            const made = Array.from({ length: step.count }, () => randomUUID());
            const res = await slot.driver.queueForeign(made);
            entry.result = res;
            if (res.queued > 0) slot.foreignIds.push(...made.slice(0, res.queued));
            break;
          }
          case 'switchType': {
            const slot = slots[step.phone];
            entry.actor = `phone:${slot.i}`;
            entry.role = slot.role;
            if (slot.alive && slot.role) entry.result = await slot.driver.switchType();
            break;
          }
          case 'syncService':
            await syncServiceNetwork(stack, step.state);
            break;
          case 'webApi':
            webDown = step.state === 'down';
            for (const slot of slots) await applyNet(slot);
            break;
          case 'settle':
            entry.result = await settle(`step ${entry.n}`);
            break;
          case 'wait':
            await sleep(step.ms);
            break;
        }
      } catch (error) {
        entry.error = error instanceof Error ? error.message : String(error);
        log(`step ${entry.n} (${step.do}) failed: ${entry.error}`);
        violations.push({ invariant: 'rig', what: `step ${entry.n} (${step.do}) could not run: ${entry.error}` });
      }
      log(`${entry.n} ${entry.actor} ${step.do}${entry.op ? ` ${entry.op.kind}` : ''}${entry.write ? (entry.write.applied ? ' applied' : ` skipped: ${entry.write.skipped}`) : ''}${entry.api ? ` -> ${entry.api.status}${entry.api.skipped ? ` (${entry.api.skipped})` : ''}` : ''}`);
    }

    // The end state: everything reachable again, then settled.
    await syncServiceNetwork(stack, 'back');
    webDown = false;
    for (const slot of slots) {
      if (!slot.alive) {
        await slot.driver.start();
        slot.alive = true;
      }
      slot.net = { api: 'up', sync: 'up' };
      await applyNet(slot);
    }
    await settle('end');

    const ctx: RunContext = { scenario, stack, set, slots, web, journal, ids, fresh, log, settleMs };
    violations.push(...(await checkInvariants(ctx)));
  } catch (error) {
    const message = error instanceof Error ? `${error.message}` : String(error);
    log(`run failed: ${message}`);
    violations.push({ invariant: 'rig', what: `the run itself failed: ${message}` });
  } finally {
    await syncServiceNetwork(stack, 'back').catch(() => undefined);
    for (const slot of slots) await drain(slot).catch(() => null);
    writeFileSync(join(dir, 'journal.json'), JSON.stringify(journal, null, 1));
    writeFileSync(
      join(dir, 'http.json'),
      JSON.stringify({ phones: Object.fromEntries(slots.map((s) => [s.i, s.http])), web: Object.fromEntries([...web].map(([r, w]) => [r, w.http])) }, null, 1),
    );
    const failed = violations.length > 0;
    const keepFiles = options.keep === 'always' || (options.keep !== 'never' && failed);
    for (const driver of freshPhones.values()) await driver?.dispose(false).catch(() => undefined);
    for (const slot of slots) await slot.driver.dispose(keepFiles).catch(() => undefined);
    await retireAccounts(stack, set).catch(() => undefined);
  }

  const writes = journal.filter((j) => j.write);
  const result: RunResult = {
    name: scenario.name,
    seed: scenario.seed,
    ok: violations.length === 0,
    violations,
    stats: {
      steps: scenario.steps.length,
      writes: writes.length,
      applied: writes.filter((j) => j.write!.applied).length,
      apiCalls: journal.filter((j) => j.api).length,
      requests: slots.reduce((sum, s) => sum + s.http.length, 0) + [...web.values()].reduce((sum, w) => sum + w.http.length, 0),
      phones: slots.length,
      ms: Date.now() - t0,
    },
    dir,
  };
  writeFileSync(join(dir, 'result.json'), JSON.stringify(result, null, 2));
  if (result.ok && options.keep !== 'always' && existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  return result;
}
