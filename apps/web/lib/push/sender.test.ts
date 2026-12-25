// apps/web/lib/push/sender.test.ts
// Sending through the gateway with every outside thing faked: devices, the gateway's
// answers, the staff bot, admin notices, the clock and the timers (nothing sleeps).
import { describe, expect, test } from "bun:test";
import {
  ADMIN_NOTICE_INTERVAL_MS,
  GatewaySender,
  RETRY_DELAYS_MS,
  type PushProblem,
  type SenderDeps,
} from "./sender";
import type { DeviceRow, GatewayRequest, PostOutcome } from "./wire";
import type { StaffBotNotice } from "../delivery/staffBot";

type Answer = PostOutcome | ((body: GatewayRequest) => PostOutcome);

function harness(opts: { devices: DeviceRow[]; linked?: string[] }) {
  let clock = 1_000_000;
  const timers: { at: number; fn: () => void; ms: number }[] = [];
  const posts: GatewayRequest[] = [];
  const answers: Answer[] = [];
  const deactivated: string[][] = [];
  const bot: { ids: string[]; notice: StaffBotNotice }[] = [];
  const admin: PushProblem[] = [];
  const logs: string[] = [];
  const linked = new Set(opts.linked ?? []);
  let fallbackAnswer: Answer = { kind: "unreachable", detail: "network" };

  const deps: SenderDeps = {
    post: async (body) => {
      posts.push(body);
      const a = answers.length > 0 ? answers.shift()! : fallbackAnswer;
      return typeof a === "function" ? a(body) : a;
    },
    devices: async (userIds, kind) =>
      opts.devices.filter(
        (d) => userIds.includes(d.userId) && (kind === "voip" ? d.platform === "ios_voip" : d.platform !== "ios_voip"),
      ),
    deactivate: async (tokens) => {
      deactivated.push(tokens);
      return tokens.length;
    },
    botReachable: async (ids) => new Set(ids.filter((id) => linked.has(id))),
    sendByBot: async (ids, notice) => {
      bot.push({ ids, notice });
      return ids;
    },
    notifyAdmins: async (p) => {
      admin.push(p);
    },
    now: () => clock,
    setTimer: (fn, ms) => {
      timers.push({ at: clock + ms, fn, ms });
    },
    log: (m) => logs.push(m),
  };

  /** Run the next timer: move the clock to it and wait for what it started. */
  async function tick(): Promise<number> {
    timers.sort((a, b) => a.at - b.at);
    const t = timers.shift();
    if (!t) throw new Error("no timer waiting");
    clock = t.at;
    t.fn();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    return t.ms;
  }

  return {
    sender: new GatewaySender(deps),
    posts,
    answers,
    deactivated,
    bot,
    admin,
    logs,
    timers,
    tick,
    setDefault: (a: Answer) => {
      fallbackAnswer = a;
    },
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const row = (userId: string, token: string, platform: DeviceRow["platform"] = "ios"): DeviceRow => ({
  id: `id-${token}`,
  userId,
  token,
  platform,
  environment: "prod",
});
const sentAll = (body: GatewayRequest): PostOutcome => ({ kind: "ok", results: body.items.map(() => ({ status: "sent" })) });
const notice = { title: "New message", body: "Open Firstline" };

describe("alerts through the gateway", () => {
  test("sent, dead and refused, each handled; refused is logged once without token or text", async () => {
    const h = harness({ devices: [row("u1", "t1"), row("u1", "t2"), row("u2", "t3"), row("u3", "t4", "android")] });
    h.answers.push({
      kind: "ok",
      results: [{ status: "sent" }, { status: "dead", reason: "Unregistered" }, { status: "dead", reason: "BadDeviceToken" }, { status: "refused", reason: "platform" }],
    });
    const res = await h.sender.sendAlerts(["u1", "u2", "u3"], notice);

    expect(h.posts.length).toBe(1);
    expect(h.posts[0].items.map((i) => i.token)).toEqual(["t1", "t2", "t3", "t4"]);
    expect(h.deactivated).toEqual([["t2", "t3"]]);
    expect(res).toEqual({ sentUserIds: ["u1"], failedUserIds: ["u2", "u3"], deadTokens: 2 });
    expect(h.timers).toEqual([]); // nothing retried
    expect(h.logs).toEqual(["push gateway refused 1 item(s): platform x1"]);
    expect(h.logs.join(" ")).not.toContain("t4");
    expect(h.logs.join(" ")).not.toContain(notice.title);
  });

  test("never a PushKit token, and no request when nobody has a device", async () => {
    const h = harness({ devices: [row("u1", "v1", "ios_voip")] });
    const res = await h.sender.sendAlerts(["u1", "u2"], notice);
    expect(h.posts).toEqual([]);
    expect(res).toEqual({ sentUserIds: [], failedUserIds: [], deadTokens: 0 });
  });

  test("batches of 500", async () => {
    const devices = Array.from({ length: 1001 }, (_, i) => row(`u${i}`, `t${i}`));
    const h = harness({ devices });
    h.setDefault(sentAll);
    const res = await h.sender.sendAlerts(devices.map((d) => d.userId), notice);
    expect(h.posts.map((p) => p.items.length)).toEqual([500, 500, 1]);
    expect(res.sentUserIds.length).toBe(1001);
  });

  test("retry after 15 s, 30 s, 60 s, 120 s, then the staff bot for linked people only, and one admin notice", async () => {
    const h = harness({ devices: [row("u1", "t1"), row("u2", "t2")], linked: ["u1"] });
    const res = await h.sender.sendAlerts(["u1", "u2"], notice);
    expect(res.failedUserIds).toEqual(["u1", "u2"]);

    const waits: number[] = [];
    while (h.timers.length > 0) waits.push(await h.tick());
    expect(waits).toEqual(RETRY_DELAYS_MS);
    expect(h.posts.length).toBe(5);
    expect(h.bot).toEqual([{ ids: ["u1"], notice: { key: "notification", ...notice } }]);
    expect(h.admin).toEqual(["unreachable"]);
    expect(h.sender.knownDown).toBe("unreachable");
  });

  test("a retry that gets through stops the retries; nobody hears from the bot", async () => {
    const h = harness({ devices: [row("u1", "t1")], linked: ["u1"] });
    await h.sender.sendAlerts(["u1"], notice);
    h.answers.push({ kind: "unreachable", detail: "timeout" }, sentAll as Answer);
    await h.tick();
    await h.tick();
    expect(h.timers).toEqual([]);
    expect(h.posts.length).toBe(3);
    expect(h.bot).toEqual([]);
    expect(h.admin).toEqual([]);
  });

  test("only the items Apple said 'retry' for are tried again", async () => {
    const h = harness({ devices: [row("u1", "t1"), row("u2", "t2")] });
    h.answers.push({ kind: "ok", results: [{ status: "sent" }, { status: "retry", reason: "TooManyRequests" }] });
    await h.sender.sendAlerts(["u1", "u2"], notice);
    h.answers.push(sentAll as Answer);
    await h.tick();
    expect(h.posts[1].items.map((i) => i.token)).toEqual(["t2"]);
  });

  test("Apple saying 'later' to the end: the bot takes over, but no admin notice (the gateway works)", async () => {
    const h = harness({ devices: [row("u1", "t1")], linked: ["u1"] });
    h.setDefault({ kind: "ok", results: [{ status: "retry", reason: "ServiceUnavailable" }] });
    await h.sender.sendAlerts(["u1"], notice);
    while (h.timers.length > 0) await h.tick();
    expect(h.bot.map((b) => b.ids)).toEqual([["u1"]]);
    expect(h.admin).toEqual([]);
    expect(h.sender.knownDown).toBeNull();
  });

  test("never twice on Telegram: someone already told there in this delivery is skipped", async () => {
    const h = harness({ devices: [row("u1", "t1"), row("u2", "t2")], linked: ["u1", "u2"] });
    const botNotice: StaffBotNotice = { key: "telegram_message", title: "From Omar", body: "Hi", notificationId: "n1" };
    await h.sender.sendAlerts(["u1", "u2"], notice, { staffBotNotice: botNotice, alreadyByBot: ["u1"] });
    while (h.timers.length > 0) await h.tick();
    expect(h.bot).toEqual([{ ids: ["u2"], notice: botNotice }]);
  });

  test("the key refused: no retry, admins told at once, linked people get the bot", async () => {
    const h = harness({ devices: [row("u1", "t1"), row("u2", "t2")], linked: ["u2"] });
    h.answers.push({ kind: "key", status: 401 });
    const res = await h.sender.sendAlerts(["u1", "u2"], notice);
    expect(h.timers).toEqual([]);
    expect(h.admin).toEqual(["key"]);
    expect(h.bot.map((b) => b.ids)).toEqual([["u2"]]);
    expect(res.failedUserIds).toEqual(["u1", "u2"]);
  });

  test("no Apple key on the gateway: same, with its own notice", async () => {
    const h = harness({ devices: [row("u1", "t1")] });
    h.answers.push({ kind: "apple_key" });
    await h.sender.sendAlerts(["u1"], notice);
    expect(h.timers).toEqual([]);
    expect(h.admin).toEqual(["apple_key"]);
  });

  test("a request the gateway calls bad is logged, not retried, nobody bothered", async () => {
    const h = harness({ devices: [row("u1", "t1")], linked: ["u1"] });
    h.answers.push({ kind: "bad_request", status: 400, detail: "bad_request" });
    await h.sender.sendAlerts(["u1"], notice);
    expect(h.timers).toEqual([]);
    expect(h.admin).toEqual([]);
    expect(h.bot).toEqual([]);
    expect(h.logs).toEqual(["push gateway turned down a request (400, bad_request)"]);
  });

  test("known down: linked people go straight to the bot until the next good answer", async () => {
    const h = harness({ devices: [row("u1", "t1"), row("u2", "t2")], linked: ["u1"] });
    h.answers.push({ kind: "key", status: 401 });
    await h.sender.sendAlerts(["u1", "u2"], notice);
    expect(h.sender.knownDown).toBe("key");
    expect(h.bot.length).toBe(1);

    // Next notice: u1 (linked) is not pushed, the bot has it; u2 is still tried.
    h.answers.push(sentAll as Answer);
    const res = await h.sender.sendAlerts(["u1", "u2"], { title: "Second", body: "b" });
    expect(h.bot.map((b) => [b.ids, b.notice.title])).toEqual([
      [["u1"], "New message"],
      [["u1"], "Second"],
    ]);
    expect(h.posts[1].items.map((i) => i.token)).toEqual(["t2"]);
    expect(res).toEqual({ sentUserIds: ["u2"], failedUserIds: ["u1"], deadTokens: 0 });
    // That answer was good: the flag is gone, the next notice is pushed to u1 again.
    expect(h.sender.knownDown).toBeNull();
    h.answers.push(sentAll as Answer);
    await h.sender.sendAlerts(["u1"], { title: "Third", body: "b" });
    expect(h.posts[2].items.map((i) => i.token)).toEqual(["t1"]);
    expect(h.bot.length).toBe(2);
  });

  test("admins hear about a problem at most once an hour", async () => {
    const h = harness({ devices: [row("u1", "t1")] });
    h.setDefault({ kind: "key", status: 401 });
    await h.sender.sendAlerts(["u1"], notice);
    h.advance(ADMIN_NOTICE_INTERVAL_MS - 1);
    await h.sender.sendAlerts(["u1"], notice);
    expect(h.admin).toEqual(["key"]);

    // A different problem in the same hour is its own notice.
    h.setDefault({ kind: "apple_key" });
    await h.sender.sendAlerts(["u1"], notice);
    expect(h.admin).toEqual(["key", "apple_key"]);

    h.advance(1);
    h.setDefault({ kind: "key", status: 401 });
    await h.sender.sendAlerts(["u1"], notice);
    expect(h.admin).toEqual(["key", "apple_key", "key"]);
  });

  test("the gateway down for long: each notice retries, admins get one notice", async () => {
    const h = harness({ devices: [row("u1", "t1")] });
    await h.sender.sendAlerts(["u1"], notice);
    await h.sender.sendAlerts(["u1"], { title: "Second", body: "b" });
    while (h.timers.length > 0) await h.tick();
    expect(h.posts.length).toBe(10);
    expect(h.admin).toEqual(["unreachable"]);
  });
});

describe("call rings through the gateway", () => {
  const ring = { callId: "c1", event: "invite", callerId: "u9", callerName: "Omar" };

  test("results map to {delivered, failed}; dead tokens turned off; never retried", async () => {
    const h = harness({ devices: [row("u1", "a1"), row("u1", "v1", "ios_voip"), row("u1", "v2", "ios_voip")] });
    h.answers.push({ kind: "ok", results: [{ status: "sent" }, { status: "dead", reason: "Unregistered" }] });
    const res = await h.sender.sendRing("u1", ring);
    expect(res).toEqual({ delivered: 1, failed: 1 });
    expect(h.posts[0].items.map((i) => [i.token, i.kind])).toEqual([
      ["v1", "voip"],
      ["v2", "voip"],
    ]);
    expect(h.deactivated).toEqual([["v2"]]);
    expect(h.timers).toEqual([]);
  });

  test("no PushKit device: nothing sent, nothing failed (as voip.go)", async () => {
    const h = harness({ devices: [row("u1", "a1")] });
    expect(await h.sender.sendRing("u1", ring)).toEqual({ delivered: 0, failed: 0 });
    expect(h.posts).toEqual([]);
  });

  test("gateway down: every device failed, no retry, no admin notice for one ring", async () => {
    const h = harness({ devices: [row("u1", "v1", "ios_voip"), row("u1", "v2", "ios_voip")] });
    expect(await h.sender.sendRing("u1", ring)).toEqual({ delivered: 0, failed: 2 });
    expect(h.timers).toEqual([]);
    expect(h.admin).toEqual([]);
  });

  test("key refused on a ring: admins told", async () => {
    const h = harness({ devices: [row("u1", "v1", "ios_voip")] });
    h.answers.push({ kind: "key", status: 401 });
    expect(await h.sender.sendRing("u1", ring)).toEqual({ delivered: 0, failed: 1 });
    expect(h.admin).toEqual(["key"]);
  });
});
