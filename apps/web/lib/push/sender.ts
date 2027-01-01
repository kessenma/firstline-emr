// apps/web/lib/push/sender.ts
// Sending through the push gateway (plan D1, D7c): devices, dead tokens, the retry queue,
// the staff-bot fallback and the admin notices. Everything it touches outside memory is
// passed in (SenderDeps), so tests run it with fakes, a fake clock and fake timers.
import type { StaffBotNotice } from "../delivery/staffBot";
import {
  alertItems,
  chunk,
  gatewayRequest,
  ringItems,
  type AlertFields,
  type DeviceRow,
  type GatewayItem,
  type GatewayRequest,
  type PostOutcome,
} from "./wire";

/** Waits before each retry (plan D7c): about 4 minutes in all. */
export const RETRY_DELAYS_MS = [15_000, 30_000, 60_000, 120_000];

/** At most one admin notice per problem in this long. */
export const ADMIN_NOTICE_INTERVAL_MS = 60 * 60 * 1000;

/** Items waiting to be retried, at most. Past it, a failed push goes to the fallback at once. */
export const MAX_QUEUED_ITEMS = 20_000;

export type PushProblem = "unreachable" | "key" | "apple_key";

export interface SenderDeps {
  post(body: GatewayRequest): Promise<PostOutcome>;
  /** Active push_devices rows of these users: alert kinds (ios, android) or ios_voip. */
  devices(userIds: string[], kind: "alert" | "voip"): Promise<DeviceRow[]>;
  /** Turn these tokens off (push_devices.is_active = false). Returns rows changed. */
  deactivate(tokens: string[]): Promise<number>;
  /** People among `userIds` the staff bot can reach now (bot on, linked). */
  botReachable(userIds: string[]): Promise<Set<string>>;
  /** Queue the notice on the staff bot for these people. Returns who was queued. */
  sendByBot(userIds: string[], notice: StaffBotNotice): Promise<string[]>;
  /** One in-app notification to every admin. */
  notifyAdmins(problem: PushProblem): Promise<void>;
  now(): number;
  setTimer(fn: () => void, ms: number): void;
  log(message: string): void;
}

export interface AlertSendOptions {
  /** What the staff bot says if push can't deliver. Default: the push title and body. */
  staffBotNotice?: StaffBotNotice;
  /** People already told on Telegram in this delivery (never told twice). */
  alreadyByBot?: string[];
}

export interface SendAlertsResult {
  /** At least one device took the push now. */
  sentUserIds: string[];
  /** Had devices, none took it now (waiting for a retry, or told by the bot instead). */
  failedUserIds: string[];
  deadTokens: number;
}

/** One sendAlerts call, followed through its retries. */
interface Delivery {
  notice: StaffBotNotice;
  /** Told on Telegram in this delivery, by the caller or by the fallback. */
  byBot: Set<string>;
  /** A device of theirs took the push. */
  sent: Set<string>;
}

interface Pending {
  delivery: Delivery;
  items: GatewayItem[];
  owners: string[];
  /** Retries done so far. */
  attempts: number;
}

export class GatewaySender {
  private problem: PushProblem | null = null;
  private lastNotice = new Map<PushProblem, number>();
  private queued = 0;

  constructor(private deps: SenderDeps) {}

  /** The gateway is known not to work right now (cleared by the next good answer). */
  get knownDown(): PushProblem | null {
    return this.problem;
  }

  get queuedItems(): number {
    return this.queued;
  }

  async sendAlerts(userIds: string[], content: AlertFields, opts: AlertSendOptions = {}): Promise<SendAlertsResult> {
    const result: SendAlertsResult = { sentUserIds: [], failedUserIds: [], deadTokens: 0 };
    const ids = Array.from(new Set(userIds.filter(Boolean)));
    if (ids.length === 0) return result;

    const delivery: Delivery = {
      notice: opts.staffBotNotice ?? { key: "notification", title: content.title, body: content.body },
      byBot: new Set(opts.alreadyByBot ?? []),
      sent: new Set(),
    };

    let rows = await this.deps.devices(ids, "alert");
    const withDevice = new Set(rows.map((r) => r.userId));

    // While the gateway is known not to work, people the staff bot reaches get it there now.
    if (this.problem) {
      const moved = await this.fallback(delivery, Array.from(withDevice));
      if (moved.length > 0) {
        const gone = new Set(moved);
        rows = rows.filter((r) => !gone.has(r.userId));
      }
    }

    const items = alertItems(rows, content);
    const ownerOf = new Map(rows.map((r) => [r.token, r.userId]));
    const owners = items.map((it) => ownerOf.get(it.token) ?? "");

    const dead: string[] = [];
    const refused: string[] = [];
    const again: { items: GatewayItem[]; owners: string[] } = { items: [], owners: [] };
    let stopped: PushProblem | null = null;
    const stoppedFor: string[] = [];

    const batches = chunk(items.map((it, i) => ({ it, owner: owners[i] })));
    for (const batch of batches) {
      const outcome = await this.deps.post(gatewayRequest(batch.map((b) => b.it)));
      if (outcome.kind === "ok") {
        this.recovered();
        outcome.results.forEach((r, i) => {
          const { it, owner } = batch[i];
          if (r.status === "sent") delivery.sent.add(owner);
          else if (r.status === "dead") dead.push(it.token);
          else if (r.status === "refused") refused.push(r.reason ?? "unknown");
          else {
            again.items.push(it);
            again.owners.push(owner);
          }
        });
      } else if (outcome.kind === "unreachable") {
        for (const b of batch) {
          again.items.push(b.it);
          again.owners.push(b.owner);
        }
      } else if (outcome.kind === "key" || outcome.kind === "apple_key") {
        stopped = outcome.kind;
        stoppedFor.push(...batch.map((b) => b.owner));
      } else {
        this.deps.log(`push gateway turned down a request (${outcome.status}${outcome.detail ? `, ${outcome.detail}` : ""})`);
      }
    }

    result.deadTokens = await this.turnOff(dead);
    this.logRefused(refused);

    if (stopped) {
      await this.failed(stopped, delivery, stoppedFor);
    }
    if (again.items.length > 0) {
      this.queue({ delivery, items: again.items, owners: again.owners, attempts: 0 });
    }

    for (const id of withDevice) {
      if (delivery.sent.has(id)) result.sentUserIds.push(id);
      else result.failedUserIds.push(id);
    }
    return result;
  }

  /** A call ring: no retry (a late ring is useless), results as today's {delivered, failed}. */
  async sendRing(userId: string, payload: Record<string, string>): Promise<{ delivered: number; failed: number }> {
    const rows = await this.deps.devices([userId], "voip");
    const items = ringItems(rows, payload);
    if (items.length === 0) return { delivered: 0, failed: 0 };

    let delivered = 0;
    let failed = 0;
    const dead: string[] = [];
    const refused: string[] = [];
    for (const batch of chunk(items)) {
      const outcome = await this.deps.post(gatewayRequest(batch));
      if (outcome.kind === "ok") {
        this.recovered();
        outcome.results.forEach((r, i) => {
          if (r.status === "sent") delivered += 1;
          else {
            failed += 1;
            if (r.status === "dead") dead.push(batch[i].token);
            if (r.status === "refused") refused.push(r.reason ?? "unknown");
          }
        });
      } else {
        failed += batch.length;
        if (outcome.kind === "key" || outcome.kind === "apple_key") {
          this.problem = outcome.kind;
          await this.tellAdmins(outcome.kind);
        } else this.deps.log(`call ring not sent: push gateway ${outcome.kind === "unreachable" ? outcome.detail : outcome.status}`);
      }
    }
    await this.turnOff(dead);
    this.logRefused(refused);
    return { delivered, failed };
  }

  private recovered(): void {
    if (this.problem) this.deps.log("push gateway answers again");
    this.problem = null;
  }

  private async turnOff(tokens: string[]): Promise<number> {
    if (tokens.length === 0) return 0;
    try {
      return await this.deps.deactivate(Array.from(new Set(tokens)));
    } catch {
      this.deps.log("could not turn off dead push tokens");
      return 0;
    }
  }

  /** "refused" is logged once per send, with reasons only (no token, no text). */
  private logRefused(reasons: string[]): void {
    if (reasons.length === 0) return;
    const counts = new Map<string, number>();
    for (const r of reasons) counts.set(r, (counts.get(r) ?? 0) + 1);
    const list = Array.from(counts, ([r, n]) => `${r} x${n}`).join(", ");
    this.deps.log(`push gateway refused ${reasons.length} item(s): ${list}`);
  }

  private queue(p: Pending): void {
    if (this.queued + p.items.length > MAX_QUEUED_ITEMS) {
      this.deps.log(`push retry queue full; ${p.items.length} item(s) go to the fallback now`);
      void this.failed(null, p.delivery, p.owners);
      return;
    }
    this.queued += p.items.length;
    this.deps.setTimer(() => {
      this.queued -= p.items.length;
      void this.retry(p);
    }, RETRY_DELAYS_MS[p.attempts]);
  }

  private async retry(p: Pending): Promise<void> {
    try {
      const { items, owners } = p;
      const outcome = await this.deps.post(gatewayRequest(items));
      const attempts = p.attempts + 1;
      const last = attempts >= RETRY_DELAYS_MS.length;

      if (outcome.kind === "ok") {
        this.recovered();
        const dead: string[] = [];
        const refused: string[] = [];
        const again: Pending = { delivery: p.delivery, items: [], owners: [], attempts };
        outcome.results.forEach((r, i) => {
          if (r.status === "sent") p.delivery.sent.add(owners[i]);
          else if (r.status === "dead") dead.push(items[i].token);
          else if (r.status === "refused") refused.push(r.reason ?? "unknown");
          else {
            again.items.push(items[i]);
            again.owners.push(owners[i]);
          }
        });
        await this.turnOff(dead);
        this.logRefused(refused);
        if (again.items.length === 0) return;
        // Apple kept saying "later": the gateway itself works, so no admin notice.
        if (last) await this.failed(null, p.delivery, again.owners);
        else this.queue(again);
        return;
      }

      if (outcome.kind === "unreachable") {
        if (last) await this.failed("unreachable", p.delivery, owners);
        else this.queue({ delivery: p.delivery, items, owners, attempts });
        return;
      }

      if (outcome.kind === "key" || outcome.kind === "apple_key") {
        await this.failed(outcome.kind, p.delivery, owners);
        return;
      }

      this.deps.log(`push gateway turned down a retry (${outcome.status})`);
    } catch {
      this.deps.log("push retry failed");
    }
  }

  /**
   * Push gave up for these people: the staff bot takes over for those it reaches, and
   * a gateway problem is reported to admins and remembered until the next good answer.
   */
  private async failed(problem: PushProblem | null, delivery: Delivery, owners: string[]): Promise<void> {
    if (problem) {
      this.problem = problem;
      await this.tellAdmins(problem);
    }
    const left = Array.from(new Set(owners)).filter((id) => id && !delivery.sent.has(id));
    await this.fallback(delivery, left);
  }

  /** Staff bot for the people it reaches, once per delivery. Returns who was queued. */
  private async fallback(delivery: Delivery, userIds: string[]): Promise<string[]> {
    const candidates = userIds.filter((id) => !delivery.byBot.has(id));
    if (candidates.length === 0) return [];
    try {
      const reachable = await this.deps.botReachable(candidates);
      const ids = candidates.filter((id) => reachable.has(id));
      if (ids.length === 0) return [];
      for (const id of ids) delivery.byBot.add(id);
      return await this.deps.sendByBot(ids, delivery.notice);
    } catch {
      this.deps.log("staff bot fallback failed");
      return [];
    }
  }

  private async tellAdmins(problem: PushProblem): Promise<void> {
    const now = this.deps.now();
    const last = this.lastNotice.get(problem);
    if (last !== undefined && now - last < ADMIN_NOTICE_INTERVAL_MS) return;
    this.lastNotice.set(problem, now);
    this.deps.log(`push problem: ${problem}`);
    try {
      await this.deps.notifyAdmins(problem);
    } catch {
      this.deps.log("could not notify admins of a push problem");
    }
  }
}

/** The admin notice for each problem (plan D7c). */
export const PROBLEM_MESSAGES: Record<PushProblem, string> = {
  unreachable:
    "iPhone push isn't reaching phones: the push gateway can't be reached. People linked to the staff bot get their notices there.",
  key: "iPhone push isn't reaching phones: this server's gateway key was refused.",
  apple_key: "iPhone push isn't reaching phones: the push gateway has no Apple key.",
};
