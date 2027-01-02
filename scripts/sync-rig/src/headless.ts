// scripts/sync-rig/src/headless.ts
// The headless phone driver: one Bun process per phone (src/phone/main.ts) with its own
// folder for the database file and the stand-ins of MMKV and the Keychain. Killing the
// process and starting it again on the same folder is "the app was killed and reopened".
import { mkdirSync, openSync, closeSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Account } from './accounts';
import type { ApiContext, ApiResult } from './apiOps';
import type { PhoneDriver, PhoneRead, PhoneStatus, SignInResult } from './driver';
import type { WriteResult } from './phone/writes';
import type { ApiOp, WriteOp } from './scenario';
import { MOBILE_SRC, RIG_DIR, type Stack } from './stack';

const CALL_TIMEOUT_MS = 90_000;

export class HeadlessPhone implements PhoneDriver {
  private proc: ReturnType<typeof Bun.spawn> | null = null;
  private seq = 0;
  private waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private ready: (() => void) | null = null;

  constructor(
    readonly name: string,
    private readonly dir: string,
    private readonly stack: Stack,
    private readonly env: Record<string, string> = {},
  ) {}

  async start(): Promise<{ restored: boolean; userId: string | null }> {
    if (this.proc) throw new Error(`${this.name} is already running`);
    mkdirSync(this.dir, { recursive: true });
    const log = openSync(join(this.dir, 'phone.log'), 'a');
    const ready = new Promise<void>((resolve) => (this.ready = resolve));
    this.proc = Bun.spawn(
      ['bun', '--preload', join(RIG_DIR, 'src/phone/preload.ts'), join(RIG_DIR, 'src/phone/main.ts')],
      {
        cwd: RIG_DIR,
        env: {
          ...process.env,
          ...this.env,
          RIG_PHONE_DIR: this.dir,
          RIG_MOBILE_SRC: MOBILE_SRC,
          // The only addresses the phone may use in plain http (src/phone/preload.ts).
          RIG_STACK_ORIGINS: `${this.stack.apiBase},${this.stack.syncBase}`,
        },
        stdout: log,
        stderr: log,
        serialization: 'json',
        ipc: (message: any) => this.onMessage(message),
      },
    );
    closeSync(log);
    const proc = this.proc;
    void proc.exited.then(() => {
      if (this.proc === proc) this.proc = null;
      for (const [, w] of this.waiting) {
        clearTimeout(w.timer);
        w.reject(new Error(`${this.name} stopped`));
      }
      this.waiting.clear();
    });
    await Promise.race([
      ready,
      proc.exited.then(() => {
        throw new Error(`${this.name} did not start; see ${join(this.dir, 'phone.log')}`);
      }),
    ]);
    return this.call('init', { apiBase: this.stack.apiBase, syncBase: this.stack.syncBase });
  }

  private onMessage(message: any): void {
    if (message?.event === 'ready') {
      this.ready?.();
      return;
    }
    const w = this.waiting.get(message?.id);
    if (!w) return;
    this.waiting.delete(message.id);
    clearTimeout(w.timer);
    if (message.ok) w.resolve(message.result);
    else w.reject(new Error(`${this.name}: ${message.error}`));
  }

  private call<T = any>(cmd: string, args: unknown = {}, timeoutMs = CALL_TIMEOUT_MS): Promise<T> {
    const proc = this.proc;
    if (!proc) return Promise.reject(new Error(`${this.name} is not running`));
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`${this.name}: no answer to ${cmd} within ${timeoutMs} ms`));
      }, timeoutMs);
      this.waiting.set(id, { resolve, reject, timer });
      proc.send({ id, cmd, args });
    });
  }

  get running(): boolean {
    return this.proc !== null;
  }

  async kill(): Promise<void> {
    const proc = this.proc;
    if (!proc) return;
    proc.kill('SIGKILL');
    await proc.exited;
    this.proc = null;
  }

  signIn(account: Account, unsent?: 'send' | 'discard' | 'cancel'): Promise<SignInResult> {
    return this.call('signIn', { email: account.email, password: account.password, unsent });
  }

  signOut(options: { remove: boolean; unsent?: 'send' | 'discard' | 'cancel' }) {
    return this.call<{ status: string; removed?: boolean }>('signOut', options);
  }

  refreshSession() {
    return this.call<{ signedIn: boolean; authorized: boolean | null }>('refresh');
  }

  write(op: WriteOp): Promise<WriteResult> {
    return this.call('write', { op });
  }

  api(op: ApiOp, ctx: Omit<ApiContext, 'selfId' | 'selfEmail'>): Promise<ApiResult> {
    return this.call('api', { op, ctx });
  }

  async setNetwork(state: { api?: 'up' | 'down'; sync?: 'up' | 'down' }): Promise<void> {
    await this.call('net', state);
  }

  async fault(fault: { kind: 'loseAnswer' | 'status'; status?: number; count?: number; path?: string; thenOffline?: boolean }): Promise<void> {
    await this.call('fault', fault);
  }

  queueForeign(ids: string[], held?: boolean) {
    return this.call<{ queued: number; skipped?: string }>('queueForeign', { ids, held });
  }

  switchType() {
    return this.call<Record<string, unknown>>('switchType');
  }

  async mark(): Promise<string | null> {
    return (await this.call<{ value: string | null }>('mark')).value;
  }

  status(): Promise<PhoneStatus> {
    return this.call('status');
  }

  async read(options?: { tables?: boolean }): Promise<PhoneRead> {
    const r = await this.call<any>('read', options ?? {});
    return { ...r, offlineQueueRows: r.offlineQueue, offlineQueue: Array.isArray(r.offlineQueue) ? r.offlineQueue.length : -1, pending: Array.isArray(r.queue) ? r.queue.length : -1 };
  }

  peekDisk() {
    return this.call<any>('peekDisk');
  }

  async dispose(keepFiles: boolean): Promise<void> {
    if (this.proc) {
      await this.call('exit', {}, 5000).catch(() => undefined);
      const proc = this.proc;
      if (proc) {
        const gone = await Promise.race([proc.exited.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 3000))]);
        if (!gone) await this.kill();
      }
    }
    if (!keepFiles && existsSync(this.dir)) rmSync(this.dir, { recursive: true, force: true });
  }
}
