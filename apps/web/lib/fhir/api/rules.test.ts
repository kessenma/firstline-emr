import { describe, expect, test } from "bun:test";
import {
  assertionKeepUntil,
  assertionTimeProblem,
  buildManifest,
  bulkStatusUrl,
  deletedBundles,
  deletionVisible,
  deletionsKeptFrom,
  exportWindow,
  pageSize,
  parseInstant,
  pollTooSoon,
  preferLenient,
  takeRequest,
  tokenExpiresAt,
  tokenIsLive,
  tokenRequestAllowed,
  transactionTimeFor,
  usageHour,
} from "./rules";
import { DELETED_PER_BUNDLE, PAGE_DEFAULT, PAGE_MAX, RATE_BURST, TOKEN_RATE_PER_MIN } from "./constants";

const T0 = new Date("2026-12-14T12:00:00.000Z");
const at = (ms: number) => new Date(T0.getTime() + ms);

describe("rate bucket (RD12)", () => {
  test("a fresh client has a full burst, then is refused with Retry-After", () => {
    let state = { tokens: RATE_BURST, at: null as Date | null };
    for (let i = 0; i < RATE_BURST; i++) {
      const d = takeRequest(state, T0);
      expect(d.allowed).toBe(true);
      state = d.state;
    }
    const refused = takeRequest(state, T0);
    expect(refused.allowed).toBe(false);
    // 300 a minute = one every 200 ms → 1 s after rounding up.
    expect(refused.retryAfterS).toBe(1);
  });
  test("refills at 300 a minute, never above the burst", () => {
    const empty = { tokens: 0, at: T0 };
    expect(takeRequest(empty, at(100)).allowed).toBe(false);
    expect(takeRequest(empty, at(200)).allowed).toBe(true);
    const later = takeRequest(empty, at(3_600_000));
    expect(later.state.tokens).toBe(RATE_BURST - 1);
  });
  test("a clock going backwards doesn't add tokens", () => {
    const d = takeRequest({ tokens: 0.5, at: T0 }, at(-60_000));
    expect(d.allowed).toBe(false);
    expect(d.state.tokens).toBe(0.5);
  });
  test("custom limits", () => {
    const d = takeRequest({ tokens: 0, at: T0 }, at(30_000), { perMin: 2, burst: 1 });
    expect(d.allowed).toBe(true);
  });
});

test("token route budget: 30 a minute", () => {
  expect(tokenRequestAllowed(TOKEN_RATE_PER_MIN - 1)).toBe(true);
  expect(tokenRequestAllowed(TOKEN_RATE_PER_MIN)).toBe(false);
});

test("polls closer than 2 s are too soon", () => {
  expect(pollTooSoon(null, T0)).toBe(false);
  expect(pollTooSoon(T0, at(1_999))).toBe(true);
  expect(pollTooSoon(T0, at(2_000))).toBe(false);
});

describe("tokens and assertions (RD3, RD5)", () => {
  test("tokens live 300 s", () => {
    const exp = tokenExpiresAt(T0);
    expect(exp.getTime() - T0.getTime()).toBe(300_000);
    expect(tokenIsLive(exp, at(299_999))).toBe(true);
    expect(tokenIsLive(exp, at(300_000))).toBe(false);
  });
  const s = T0.getTime() / 1000;
  test("exp in the past (beyond leeway) is expired", () => {
    expect(assertionTimeProblem({ exp: s - 61 }, T0)).toBe("expired");
    expect(assertionTimeProblem({ exp: s - 59 }, T0)).toBeNull();
    expect(assertionTimeProblem({}, T0)).toBe("expired");
    expect(assertionTimeProblem({ exp: "soon" }, T0)).toBe("expired");
  });
  test("exp more than 5 minutes ahead (plus leeway) is refused", () => {
    expect(assertionTimeProblem({ exp: s + 360 }, T0)).toBeNull();
    expect(assertionTimeProblem({ exp: s + 361 }, T0)).toBe("too_far");
  });
  test("nbf or iat in the future (a clock off by over a minute)", () => {
    expect(assertionTimeProblem({ exp: s + 100, nbf: s + 120 }, T0)).toBe("not_yet");
    expect(assertionTimeProblem({ exp: s + 100, iat: s + 30 }, T0)).toBeNull();
  });
  test("a used jti is kept until the assertion can't be accepted any more", () => {
    expect(assertionKeepUntil(s + 300).getTime()).toBe(T0.getTime() + 360_000);
  });
});

test("_count: default, cap, refusal", () => {
  expect(pageSize(null)).toBe(PAGE_DEFAULT);
  expect(pageSize("10")).toBe(10);
  expect(pageSize("5000")).toBe(PAGE_MAX);
  expect(pageSize("-1")).toBeNull();
  expect(pageSize("ten")).toBeNull();
});

test("Prefer: handling=lenient", () => {
  expect(preferLenient("handling=lenient")).toBe(true);
  expect(preferLenient("respond-async, handling = lenient")).toBe(true);
  expect(preferLenient("handling=strict")).toBe(false);
  expect(preferLenient(null)).toBe(false);
});

describe("time window (RD10, RD22)", () => {
  test("_since must be a FHIR instant with a zone", () => {
    expect(parseInstant("2026-12-01T00:00:00Z")?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(parseInstant("2026-12-01T00:00:00.5+02:00")?.toISOString()).toBe("2026-11-30T22:00:00.500Z");
    expect(parseInstant("2026-12-01")).toBeNull();
    expect(parseInstant("2026-12-01T00:00:00")).toBeNull();
    expect(parseInstant("yesterday")).toBeNull();
  });
  test("transactionTime is the kick-off minus 10 minutes", () => {
    expect(transactionTimeFor(T0).toISOString()).toBe("2026-12-14T11:50:00.000Z");
  });
  test("until defaults to transactionTime and is never later", () => {
    expect(exportWindow({ kickoff: T0 }).until.toISOString()).toBe("2026-12-14T11:50:00.000Z");
    const asked = new Date("2026-12-10T00:00:00Z");
    expect(exportWindow({ kickoff: T0, until: asked }).until).toBe(asked);
    expect(exportWindow({ kickoff: T0, until: at(1) }).until.toISOString()).toBe("2026-12-14T11:50:00.000Z");
  });
  test("a _since before the last restore is dropped (everything is sent)", () => {
    const w = exportWindow({
      kickoff: T0,
      since: new Date("2026-12-01T00:00:00Z"),
      lastRestoreAt: new Date("2026-12-05T00:00:00Z"),
    });
    expect(w.since).toBeNull();
    expect(w.sinceHonoured).toBe(false);
  });
  test("a _since older than the kept deletion records says so", () => {
    expect(deletionsKeptFrom(T0).toISOString()).toBe("2025-12-14T12:00:00.000Z");
    expect(exportWindow({ kickoff: T0, since: new Date("2025-12-01T00:00:00Z") }).deletionsComplete).toBe(false);
    expect(exportWindow({ kickoff: T0, since: new Date("2026-06-01T00:00:00Z") }).deletionsComplete).toBe(true);
    expect(exportWindow({ kickoff: T0 }).deletionsComplete).toBe(true);
  });
});

describe("which deletions a client sees (RD19)", () => {
  const since = new Date("2026-12-01T00:00:00Z");
  const until = new Date("2026-12-14T11:50:00Z");
  const base = { since, until, types: ["Patient", "Condition", "Location"], level: "system" as const };
  const rec = (over: Partial<Parameters<typeof deletionVisible>[0]> = {}) => ({
    resourceType: "Patient",
    resourceId: "p1",
    patientId: "p1",
    missionId: "m1",
    deletedAt: new Date("2026-12-10T00:00:00Z"),
    ...over,
  });
  const all = { ...base, patientScope: "all" as const, missionIds: [] };
  const m1 = { ...base, patientScope: "missions" as const, missionIds: ["m1"] };
  test("inside (since, until] only", () => {
    expect(deletionVisible(rec(), all)).toBe(true);
    expect(deletionVisible(rec({ deletedAt: since }), all)).toBe(false);
    expect(deletionVisible(rec({ deletedAt: until }), all)).toBe(true);
    expect(deletionVisible(rec({ deletedAt: new Date("2026-12-14T11:55:00Z") }), all)).toBe(false);
  });
  test("types asked and granted only", () => {
    expect(deletionVisible(rec({ resourceType: "Observation" }), all)).toBe(false);
  });
  test("a mission-scoped client sees its missions only; no mission means All-patients only", () => {
    expect(deletionVisible(rec(), m1)).toBe(true);
    expect(deletionVisible(rec({ missionId: "m2" }), m1)).toBe(false);
    expect(deletionVisible(rec({ missionId: null }), m1)).toBe(false);
    expect(deletionVisible(rec({ missionId: null }), all)).toBe(true);
  });
  test("a deleted mission's Location reaches clients of that mission", () => {
    const loc = rec({ resourceType: "Location", resourceId: "m1", patientId: null });
    expect(deletionVisible(loc, m1)).toBe(true);
    expect(deletionVisible(loc, { ...m1, missionIds: ["m2"] })).toBe(false);
    expect(deletionVisible(loc, { ...all, level: "patient" })).toBe(false);
  });
  test("a Group export carries that mission's patients' deletions only", () => {
    const g = { ...all, level: "group" as const, group: "m1" };
    expect(deletionVisible(rec(), g)).toBe(true);
    expect(deletionVisible(rec({ missionId: "m2" }), g)).toBe(false);
    expect(deletionVisible(rec({ resourceType: "Location", patientId: null }), g)).toBe(false);
    expect(deletionVisible(rec(), { ...g, group: undefined })).toBe(false);
  });
});

describe("the deleted file (S9)", () => {
  test("transaction Bundles of DELETE entries, each type/id once, none that is in the output", () => {
    const records = [
      { resourceType: "Patient", resourceId: "a" },
      { resourceType: "Condition", resourceId: "b" },
      { resourceType: "Patient", resourceId: "a" },
      { resourceType: "Observation", resourceId: "c" },
    ];
    const bundles = deletedBundles(records, { now: T0, inOutput: (k) => k === "Observation/c" });
    expect(bundles).toHaveLength(1);
    expect(bundles[0].type).toBe("transaction");
    expect(bundles[0].entry).toEqual([
      { request: { method: "DELETE", url: "Patient/a" } },
      { request: { method: "DELETE", url: "Condition/b" } },
    ]);
  });
  test(`splits every ${DELETED_PER_BUNDLE} entries; nothing → no lines`, () => {
    const records = Array.from({ length: DELETED_PER_BUNDLE + 1 }, (_, i) => ({
      resourceType: "Patient",
      resourceId: `p${i}`,
    }));
    const bundles = deletedBundles(records, { now: T0 });
    expect(bundles.map((b) => b.entry.length)).toEqual([DELETED_PER_BUNDLE, 1]);
    expect(deletedBundles([], { now: T0 })).toEqual([]);
  });
});

describe("manifest (S6, S9)", () => {
  const args = {
    fhirBase: "https://emr.example.org/api/fhir/",
    jobId: "0b9f5a3e-1111-4222-8333-944445555666",
    transactionTime: new Date("2026-12-14T11:50:00Z"),
    request: "https://emr.example.org/api/fhir/$export?_since=2026-12-01T00:00:00Z",
    files: [
      { resourceType: "Patient", lines: 3 },
      { resourceType: "Condition", lines: 0 },
    ],
    hadSince: true,
    deletedLines: 2,
    errorLines: 0,
  };
  test("output, deleted and error items", () => {
    const m = buildManifest(args);
    expect(m.requiresAccessToken).toBe(true);
    expect(m.transactionTime).toBe("2026-12-14T11:50:00.000Z");
    expect(m.output).toEqual([
      {
        type: "Patient",
        url: "https://emr.example.org/api/fhir/bulk/0b9f5a3e-1111-4222-8333-944445555666/Patient.ndjson",
        count: 3,
      },
    ]);
    expect(m.deleted).toEqual([
      {
        type: "Bundle",
        url: "https://emr.example.org/api/fhir/bulk/0b9f5a3e-1111-4222-8333-944445555666/deleted.ndjson",
        count: 2,
      },
    ]);
    expect(m.error).toEqual([]);
  });
  test("no deleted key without _since; an empty array when nothing was deleted", () => {
    expect("deleted" in buildManifest({ ...args, hadSince: false })).toBe(false);
    expect(buildManifest({ ...args, deletedLines: 0 }).deleted).toEqual([]);
  });
  test("status URL", () => {
    expect(bulkStatusUrl("https://x.example/api/fhir", args.jobId)).toBe(
      `https://x.example/api/fhir/bulk/${args.jobId}`,
    );
  });
});

test("usage rows count per UTC hour", () => {
  expect(usageHour(new Date("2026-12-14T12:34:56.789Z")).toISOString()).toBe("2026-12-14T12:00:00.000Z");
});
