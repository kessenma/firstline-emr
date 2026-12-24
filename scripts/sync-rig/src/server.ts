// scripts/sync-rig/src/server.ts
// A web user of a scenario: requests through the web API with that account's own session.
// The session is a Bearer token from the sign-in route (a browser has a cookie instead; the
// routes read both through the same session check).
import { mobileLogin, type Account } from './accounts';
import { runApiOp, type ApiContext, type ApiRequest, type ApiResult, type Send } from './apiOps';
import type { HttpLog } from './phone/net';
import type { ApiOp } from './scenario';
import type { Stack } from './stack';

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export class WebUser {
  private token: string | null = null;
  readonly http: HttpLog[] = [];
  private seq = 0;

  constructor(
    private readonly stack: Stack,
    readonly account: Account,
  ) {}

  async login(): Promise<boolean> {
    const res = await mobileLogin(this.stack, this.account.email, this.account.password);
    this.token = res.token;
    return !!res.token;
  }

  readonly send: Send = async (req: ApiRequest) => {
    const body = req.body === undefined ? undefined : JSON.stringify(req.body);
    const path = `/api${req.path}`;
    const entry: HttpLog = {
      n: ++this.seq,
      at: Date.now(),
      method: req.method,
      path: path.replace(/=[^&]*/g, '=…'),
      status: 0,
      ids: [...new Set(`${path} ${body ?? ''}`.match(UUID) ?? [])].slice(0, 30),
      ms: 0,
    };
    this.http.push(entry);
    const t0 = Date.now();
    // No reused connections: a dev server closes idle ones, and a request written to a
    // socket that is closing can fail with ECONNRESET (seen once in about 80 scenarios).
    const res = await fetch(`${this.stack.apiBase}${path}`, {
      method: req.method,
      headers: { 'Content-Type': 'application/json', Connection: 'close', ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
      body,
      keepalive: false,
    });
    entry.status = res.status;
    entry.ms = Date.now() - t0;
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  async run(op: ApiOp, ctx: Omit<ApiContext, 'selfId' | 'selfEmail'>): Promise<ApiResult> {
    if (!this.token && !(await this.login())) return { status: 0, writes: [], skipped: 'this web user cannot sign in' };
    const full: ApiContext = {
      ...ctx,
      selfId: this.account.id,
      selfEmail: this.account.email,
      selfName: `${this.account.firstName} ${this.account.lastName}`,
    };
    let result = await runApiOp(op, full, this.send);
    // A session the server ended (phones signed out by an admin): a web user signs in again.
    if (result.status === 401 && (await this.login())) result = await runApiOp(op, full, this.send);
    return result;
  }

  /** GET with this account's session; for the access check. */
  async get(path: string): Promise<number> {
    if (!this.token && !(await this.login())) return 0;
    return (await this.send({ method: 'GET', path })).status;
  }
}
