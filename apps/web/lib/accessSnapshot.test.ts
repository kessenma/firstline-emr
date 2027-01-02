// The text of an access snapshot (lib/accessSnapshot.ts; printed by scripts/access-snapshot.ts).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CLINICIAN, CLINICIAN_WORDS, TRIAGE } from "@firstline/shared/user";
import {
  asPostgresQuery,
  parameterQueries,
  snapshotLines,
  type SnapshotAccount,
  type SnapshotInput,
  type SnapshotPatient,
} from "./accessSnapshot";

const RULES = readFileSync(resolve(import.meta.dir, "../../powersync-server/config/sync-rules.yaml"), "utf8");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function account(n: number, over: Partial<SnapshotAccount> = {}): SnapshotAccount {
  return {
    id: id(n),
    email: `person${n}@example.test`,
    accountType: CLINICIAN,
    authorized: true,
    isAdmin: false,
    demoSpace: null,
    isDemoVisitor: false,
    specialties: ["Spine"],
    scopeKept: "chart",
    scopeWanted: "chart",
    held: [],
    buckets: [],
    ...over,
  };
}

function patient(n: number, over: Partial<SnapshotPatient> = {}): SnapshotPatient {
  return { id: id(100 + n), demoSpace: null, specialties: [], careTeam: [], careTeamUserIds: [], lookUserIds: [], ...over };
}

function input(over: Partial<SnapshotInput> = {}): SnapshotInput {
  return {
    accounts: [
      account(1, { held: [{ patientId: id(101), reason: "specialty" }], buckets: [{ bucket: "chart", values: [id(101)] }] }),
      account(2, { accountType: TRIAGE, specialties: [], scopeKept: "all", scopeWanted: "all" }),
      account(3, { authorized: null, scopeKept: null, scopeWanted: null }),
      account(4, { isAdmin: true, scopeKept: "all", scopeWanted: "all" }),
    ],
    patients: [
      patient(1, { specialties: ["Spine"] }),
      patient(2, { specialties: ["Foot & Ankle"], careTeamUserIds: [id(1)] }),
      patient(3, { specialties: ["Foot & Ankle"] }),
      patient(4, { demoSpace: id(900), specialties: ["Spine"] }),
    ],
    storedWords: [
      { word: CLINICIAN, count: 3 },
      { word: TRIAGE, count: 1 },
    ],
    rules: { buckets: 2, queries: 2, digest: "abc" },
    ...over,
  };
}

const compared = (lines: string[]) => lines.filter((l) => !l.startsWith("#"));

describe("the sync rules' parameter queries", () => {
  const queries = parameterQueries(RULES);

  test("every bucket of the rules file is read, each with at least one query", () => {
    const names = [...RULES.matchAll(/\n {2}([a-z_]+):\n/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(10);
    expect([...new Set(queries.map((q) => q.bucket))].sort()).toEqual([...names].sort());
    for (const q of queries) expect(q.query).toMatch(/^SELECT /);
  });

  test("the per-chart bucket asks patient_access, and every query names the account", () => {
    expect(queries.find((q) => q.bucket === "chart")?.query).toBe(
      "SELECT patient_id FROM patient_access WHERE user_id = request.user_id()",
    );
    for (const q of queries) {
      expect(q.query).toContain("request.user_id()");
      expect(asPostgresQuery(q.query)).not.toContain("request.");
      expect(asPostgresQuery(q.query)).toContain("$1::uuid");
    }
  });

  test("a list, a single query and comments are all read", () => {
    const text = [
      "bucket_definitions:",
      "  one:",
      "    # a comment",
      "    parameters:",
      "      - SELECT a FROM t",
      "        WHERE u = request.user_id()",
      "      - SELECT b FROM t WHERE u = request.user_id()",
      "    data:",
      "      - SELECT * FROM x WHERE a = bucket.a",
      "  two:",
      "    parameters: SELECT c FROM t WHERE u = request.user_id()",
      "    data:",
      "      - SELECT * FROM y",
      "  three:",
      "    data:",
      "      - SELECT * FROM z",
    ].join("\n");
    expect(parameterQueries(text)).toEqual([
      { bucket: "one", query: "SELECT a FROM t WHERE u = request.user_id()" },
      { bucket: "one", query: "SELECT b FROM t WHERE u = request.user_id()" },
      { bucket: "two", query: "SELECT c FROM t WHERE u = request.user_id()" },
    ]);
  });
});

describe("the snapshot's text", () => {
  test("says, per account, what is held and what the chart rule answers", () => {
    const text = snapshotLines(input()).join("\n");
    expect(text).toContain("accounts 4: clinician 3, triage 1; approved=waiting 1, approved=yes 3; with admin rights 1; demo visitors 0");
    expect(text).toContain("patients 4: in no demo space 3, in 1 demo spaces 1");
    expect(text).toContain(`account ${id(1)} kind=clinician approved=yes admin=no space=- visitor=no specialties=1 scope=chart wanted=chart`);
    expect(text).toContain(`    ${id(101)} specialty`);
    expect(text).toContain("  rule 3: opens:allowed-care-team 1, opens:allowed-specialty-match 1, refused:specialty-mismatch 1; outside its space 1;");
    expect(text).toContain(`    ${id(103)} refused:specialty-mismatch`);
    expect(text).toContain("  rule: no session (not approved)");
    expect(text).toContain("  rule 3: opens:allowed-admin 3; outside its space 1;");
  });

  test("holds no name, e-mail address or specialty: ids, counts and fixed words only", () => {
    const lines = snapshotLines(input());
    const text = lines.join("\n");
    for (const secret of ["example.test", "person1", "Spine", "Foot", "Ankle", "@"]) expect(text).not.toContain(secret);
    const allowed =
      /^(?:[0-9a-f-]{36}|[0-9a-f]{16}|\d+[,;:]?|accounts|patients|charts|held|account|bucket|rule|rule:|digest|none;?|in|no|demo|space|spaces|with|admin|rights|visitors|outside|its|session|\(not|approved\)|did|not|run|[a-z_]+:|[a-z_]+,?|(?:kind|approved|admin|space|visitor|specialties|scope|wanted)=[a-z0-9-]+,?;?|(?:opens|refused):[a-z-]+,?;?)$/;
    for (const line of compared(lines)) {
      for (const token of line.trim().split(/\s+/)) {
        expect(`${token} ${allowed.test(token)}`).toBe(`${token} true`);
      }
    }
  });

  test("does not depend on the order rows arrive in", () => {
    const a = input();
    const b = input();
    b.accounts.reverse();
    b.patients.reverse();
    b.accounts.forEach((x) => x.held.reverse());
    expect(snapshotLines(b)).toEqual(snapshotLines(a));
  });

  test("a chart that moves changes the compared lines and the digest", () => {
    const before = snapshotLines(input());
    const moved = input();
    moved.accounts[0].held.push({ patientId: id(103), reason: "specialty" });
    const after = snapshotLines(moved);
    expect(compared(after)).not.toEqual(compared(before));
    expect(after.at(-1)).not.toBe(before.at(-1));
    // So does a change in what the rule answers, with nothing else changed.
    const ruled = input();
    ruled.patients[2].specialties = ["Spine"];
    expect(snapshotLines(ruled).at(-1)).not.toBe(before.at(-1));
  });

  test("the stored word is on a # line only: a rename of the word changes no compared line", () => {
    const before = snapshotLines(input());
    // The other word a clinician can be stored under: the one from before the rename.
    const other = CLINICIAN_WORDS.find((word) => word !== CLINICIAN)!;
    const renamed = input({ storedWords: [{ word: other, count: 3 }, { word: TRIAGE, count: 1 }] });
    for (const a of renamed.accounts) if (a.accountType === CLINICIAN) a.accountType = other;
    const after = snapshotLines(renamed);
    expect(after).not.toEqual(before);
    expect(compared(after)).toEqual(compared(before));
    expect(after.at(-1)).toBe(before.at(-1));
  });

  test("summary leaves out the lines for single patients and keeps every digest", () => {
    const full = snapshotLines(input());
    const summary = snapshotLines(input(), { summary: true });
    expect(summary.length).toBeLessThan(full.length);
    expect(summary.some((l) => l.startsWith("    "))).toBe(false);
    for (const line of full.filter((l) => /^ {2}(held|rule|bucket)/.test(l))) expect(summary).toContain(line);
  });

  test("a parameter query that did not run is said, not left out", () => {
    const one = input();
    one.accounts[0].buckets = [{ bucket: "chart", values: null }];
    expect(snapshotLines(one)).toContain("  bucket chart: did not run");
  });
});
