// The gate before every patient of a batch (docs/features/medgemma, Builds and the model): the
// update's hold and, when the model runs on this server, the memory check; what a pause writes
// and who is told; and the batch loop that asks before each patient. No database, no model.
import { describe, expect, test } from "bun:test";
import { mayContinue, pauseView, recordPause, type ContinueDeps } from "./pauseGate";
import { runBatchLoop } from "./batchLoop";
import { MedGemmaError } from "./client";
import type { GateDeps } from "./batchGate";

const GB = 1024 ** 3;
const T = new Date("2027-01-01T10:00:00.000Z");

function cdeps(over: Partial<ContinueDeps> = {}): ContinueDeps & { reads: string[] } {
  const reads: string[] = [];
  return {
    reads,
    runsOn: "this_server",
    hold: async () => (reads.push("hold"), { held: false, ended: "none" }),
    freeBytes: async () => (reads.push("free"), 3 * GB),
    pressure: async () => (reads.push("pressure"), 0.5),
    ...over,
  };
}

describe("mayContinue", () => {
  test("no hold, memory fine: run", async () => {
    expect(await mayContinue(cdeps())).toEqual({ run: true });
  });

  test("a hold pauses, whatever the memory, with the update's line", async () => {
    const d = cdeps({ hold: async () => ({ held: true, until: new Date(T.getTime() + 60_000), reason: "update" }) });
    expect(await mayContinue(d)).toEqual({ run: false, reason: "hold", freeGb: null, pressure: null, text: "Suggestions paused while the server updates" });
    expect(d.reads).toEqual([]);
  });

  test("low memory on this server pauses with the figure", async () => {
    const d = cdeps({ freeBytes: async () => 1.2 * GB });
    expect(await mayContinue(d)).toEqual({
      run: false,
      reason: "memory",
      freeGb: 1.2,
      pressure: 0.5,
      text: "Suggestions paused: server memory is low (1.2 GB free)",
    });
  });

  test("memory pressure on this server pauses", async () => {
    const r = await mayContinue(cdeps({ pressure: async () => 40 }));
    expect(r.run).toBe(false);
    expect(r.run === false && r.reason).toBe("pressure");
  });

  test("a model on the organization's own machine: memory is not read, only the hold", async () => {
    const d = cdeps({ runsOn: "own_machine", freeBytes: async () => 0.1 * GB, pressure: async () => 99 });
    expect(await mayContinue(d)).toEqual({ run: true });
    expect(d.reads).toEqual(["hold"]);
  });

  test("a hold that can't be read does not stop the batch (memory still counts)", async () => {
    const d = cdeps({ hold: async () => Promise.reject(new Error("db down")) });
    expect(await mayContinue(d)).toEqual({ run: true });
  });
});

function gdeps() {
  const writes: Record<string, unknown>[] = [];
  const told: string[] = [];
  const d: GateDeps = {
    freeBytes: async () => null,
    write: async (f) => void writes.push(f),
    notifyAdmins: async (m) => void told.push(m),
  };
  return { d, writes, told };
}

describe("recordPause", () => {
  const memory = { run: false as const, reason: "memory" as const, freeGb: 1.2, pressure: 0, text: "Suggestions paused: server memory is low (1.2 GB free)" };
  const hold = { run: false as const, reason: "hold" as const, freeGb: null, pressure: null, text: "Suggestions paused while the server updates" };

  test("writes the line, the reason and a next try in one minute (not the next slot)", async () => {
    const g = gdeps();
    await recordPause(memory, { waitedNoticeOn: null }, T, g.d);
    expect(g.writes).toEqual([
      {
        nextRunAt: new Date(T.getTime() + 60_000),
        runRequestedAt: null,
        lastPostponedAt: T,
        lastPostponedDetail: "Suggestions paused: server memory is low (1.2 GB free)",
        pausedReason: "memory",
        waitedNoticeOn: "2027-01-01",
      },
    ]);
  });

  test("low memory tells the admins once a day", async () => {
    const g = gdeps();
    await recordPause(memory, { waitedNoticeOn: null }, T, g.d);
    expect(g.told).toEqual(["Suggestions paused: server memory is low (1.2 GB free). It tries again every minute."]);
    const again = gdeps();
    await recordPause(memory, { waitedNoticeOn: "2027-01-01" }, T, again.d);
    expect(again.told).toEqual([]);
    expect(again.writes[0]).not.toHaveProperty("waitedNoticeOn");
  });

  test("an update's hold is not a notice: it is planned, and the section says it", async () => {
    const g = gdeps();
    await recordPause(hold, { waitedNoticeOn: null }, T, g.d);
    expect(g.told).toEqual([]);
    expect(g.writes[0]).toMatchObject({ pausedReason: "hold", lastPostponedDetail: "Suggestions paused while the server updates" });
    expect(g.writes[0]).not.toHaveProperty("waitedNoticeOn");
  });
});

describe("the batch loop asks before every patient", () => {
  const people = ["p1", "p2", "p3", "p4"];

  test("all run: every patient, in order", async () => {
    const done: string[] = [];
    const r = await runBatchLoop(people, async (p) => (done.push(p), {}), { deadline: new Date(T.getTime() + 3_600_000), now: () => T, check: async () => ({ run: true }) });
    expect(done).toEqual(people);
    expect(r).toEqual({ count: 4, error: null, unreachable: false, paused: null });
  });

  test("a pause before the third: two done, the rest untouched, the pause handed back", async () => {
    const done: string[] = [];
    let asked = 0;
    const pause = { run: false as const, reason: "memory" as const, freeGb: 1.1, pressure: 0, text: "x" };
    const r = await runBatchLoop(people, async (p) => (done.push(p), {}), {
      deadline: new Date(T.getTime() + 3_600_000),
      now: () => T,
      check: async () => (++asked <= 2 ? { run: true } : pause),
    });
    expect(done).toEqual(["p1", "p2"]);
    expect(asked).toBe(3);
    expect(r).toEqual({ count: 2, error: null, unreachable: false, paused: pause });
  });

  test("a pause before the first: nothing is sent", async () => {
    const done: string[] = [];
    const pause = { run: false as const, reason: "hold" as const, freeGb: null, pressure: null, text: "x" };
    const r = await runBatchLoop(people, async (p) => (done.push(p), {}), { deadline: new Date(T.getTime() + 60_000), now: () => T, check: async () => pause });
    expect(done).toEqual([]);
    expect(r.count).toBe(0);
    expect(r.paused).toBe(pause);
  });

  test("the model unreachable ends the batch as before", async () => {
    const r = await runBatchLoop(people, async () => ({ error: new MedGemmaError("gone", "unreachable") }), {
      deadline: new Date(T.getTime() + 60_000),
      now: () => T,
      check: async () => ({ run: true }),
    });
    expect(r).toEqual({ count: 1, error: "gone", unreachable: true, paused: null });
  });

  test("three errors in a row end it; the deadline stops it", async () => {
    const r = await runBatchLoop(people, async () => ({ error: new MedGemmaError("bad", "bad_answer") }), {
      deadline: new Date(T.getTime() + 60_000),
      now: () => T,
      check: async () => ({ run: true }),
    });
    expect(r.count).toBe(3);
    const late = await runBatchLoop(people, async () => ({}), { deadline: T, now: () => T, check: async () => ({ run: true }) });
    expect(late.count).toBe(0);
  });
});
describe("what the admin section shows (pauseView)", () => {
  const none = { holdUntil: null, holdReason: null, holdCommit: null, pausedReason: null, lastPostponedDetail: null, nextRunAt: null };

  test("nothing paused: nothing", () => {
    expect(pauseView(none, T, "aaaaaaa")).toBeNull();
  });

  test("a hold standing: the update's line, trying again when it ends", () => {
    const s = { ...none, holdUntil: new Date(T.getTime() + 20 * 60_000), holdReason: "update", holdCommit: "aaaaaaa" };
    expect(pauseView(s, T, "aaaaaaa")).toEqual({
      reason: "hold",
      text: "Suggestions paused while the server updates",
      retryAt: new Date(T.getTime() + 20 * 60_000).toISOString(),
    });
  });

  test("a hold of another version is not shown (it has ended)", () => {
    const s = { ...none, holdUntil: new Date(T.getTime() + 20 * 60_000), holdReason: "update", holdCommit: "bbbbbbb" };
    expect(pauseView(s, T, "aaaaaaa")).toBeNull();
  });

  test("a batch paused for memory: its line and the next try", () => {
    const s = { ...none, pausedReason: "memory", lastPostponedDetail: "Suggestions paused: server memory is low (1.2 GB free)", nextRunAt: new Date(T.getTime() + 60_000) };
    expect(pauseView(s, T, "aaaaaaa")).toEqual({
      reason: "memory",
      text: "Suggestions paused: server memory is low (1.2 GB free)",
      retryAt: new Date(T.getTime() + 60_000).toISOString(),
    });
  });

  test("a batch paused by a hold that has since ended: nothing", () => {
    const s = { ...none, pausedReason: "hold", lastPostponedDetail: "Suggestions paused while the server updates", nextRunAt: new Date(T.getTime() + 60_000) };
    expect(pauseView(s, T, "aaaaaaa")).toBeNull();
  });
});
