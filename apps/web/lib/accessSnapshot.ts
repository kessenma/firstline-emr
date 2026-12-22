// apps/web/lib/accessSnapshot.ts
//
// The text of an access snapshot (scripts/access-snapshot.ts reads the database and prints it):
// for every account, which charts the database gives its phone (sync_scope, patient_access and
// each sync bucket's parameter query) and what the chart rule answers for every patient.
//
// It exists to compare a database before and after a change that must move nobody's charts
// (docs/features/specialties-and-demo-entry, "Tests that prove it"). So the text holds ids,
// counts and digests only, never a name, an e-mail address or a specialty; its order depends on
// ids alone; and whatever a rename of the stored account word changes is on lines that start
// with "#", which a comparison leaves out.
//
// This module is pure (no database), so the text is unit-tested.

import { createHash } from "node:crypto";
import type { ChartAccessCareTeamMember } from "@firstline/shared/care-team";
import { isClinician, isTriage } from "@firstline/shared/user";
import { chartAccessFor, inSameDemoSpace } from "@/lib/patient/chartAccess";

export interface SnapshotAccount {
  id: string;
  /** Used by the chart rule only. Never printed. */
  email: string | null;
  accountType: string | null;
  /** true approved, null waiting, false denied. */
  authorized: boolean | null;
  isAdmin: boolean;
  demoSpace: string | null;
  isDemoVisitor: boolean;
  /** Used by the chart rule only. Only their number is printed. */
  specialties: string[];
  /** `sync_scope.scope` as kept, and what chart_sync_scope_for() says it should be. */
  scopeKept: string | null;
  scopeWanted: string | null;
  /** The account's `patient_access` rows. */
  held: { patientId: string; reason: string }[];
  /** Each sync bucket's parameter query, run for this account. `values` null: it did not run. */
  buckets: { bucket: string; values: string[] | null }[];
}

export interface SnapshotPatient {
  id: string;
  demoSpace: string | null;
  specialties: string[] | null;
  careTeam: ChartAccessCareTeamMember[] | null;
  careTeamUserIds: string[];
  lookUserIds: string[];
}

export interface SnapshotInput {
  accounts: SnapshotAccount[];
  patients: SnapshotPatient[];
  /** The stored account words with how many accounts hold each (for a "#" line). */
  storedWords: { word: string; count: number }[];
  /** How many buckets and parameter queries the rules file gave. */
  rules: { buckets: number; queries: number; digest: string };
}

export interface SnapshotOptions {
  /** Counts and digests only: leave out the lines that name one patient each. */
  summary?: boolean;
}

/** Each bucket's parameter queries, as written in the sync rules file (comments left out). */
export function parameterQueries(rulesYaml: string): { bucket: string; query: string }[] {
  const out: { bucket: string; query: string }[] = [];
  const text = `\n${rulesYaml.replace(/\r\n/g, "\n")}`;
  const names = [...text.matchAll(/\n {2}([a-z_][a-z0-9_]*):\n/g)];
  names.forEach((match, i) => {
    const start = match.index! + match[0].length;
    const end = i + 1 < names.length ? names[i + 1].index! : text.length;
    const body = text
      .slice(start, end)
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");
    const parameters = `\n${body}`.split(/\n {4}parameters:/)[1]?.split(/\n {4}[a-z_]+:/)[0] ?? "";
    const queries = parameters.trim().startsWith("-")
      ? `\n${parameters}`.split(/\n\s+- /).slice(1)
      : parameters.trim()
        ? [parameters]
        : [];
    for (const query of queries) out.push({ bucket: match[1], query: query.replace(/\s+/g, " ").trim() });
  });
  return out;
}

/** A parameter query as Postgres can run it for one account: the account's id is `$1`. */
export function asPostgresQuery(query: string): string {
  return query.replace(/request\.user_id\(\)|token_parameters\.user_id/g, "$1::uuid");
}

export function digest(values: readonly string[]): string {
  return createHash("sha256").update([...values].sort().join("\n")).digest("hex").slice(0, 16);
}

function counted(values: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([v, n]) => `${v} ${n}`)
    .join(", ");
}

function kindOf(accountType: string | null): "clinician" | "triage" | "other" {
  return isClinician(accountType) ? "clinician" : isTriage(accountType) ? "triage" : "other";
}

function approval(authorized: boolean | null): "yes" | "waiting" | "denied" {
  return authorized === true ? "yes" : authorized === false ? "denied" : "waiting";
}

const byId = <T extends { id: string }>(rows: readonly T[]) =>
  [...rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** The snapshot's lines. The last line is a digest of every line above it that is compared. */
export function snapshotLines(input: SnapshotInput, options: SnapshotOptions = {}): string[] {
  const accounts = byId(input.accounts);
  const patients = byId(input.patients);
  const lines: string[] = [];
  const add = (line: string) => lines.push(line);

  add("# access snapshot (apps/web/scripts/access-snapshot.ts)");
  add("# Lines that start with # are left out of a comparison and of the digest at the end.");
  add(
    `# stored account words: ${
      input.storedWords.map((w) => `${w.word} ${w.count}`).join(", ") || "none"
    }`,
  );
  add(
    `# sync rules: ${input.rules.buckets} buckets, ${input.rules.queries} parameter queries, digest ${input.rules.digest}`,
  );

  const kinds = accounts.map((a) => kindOf(a.accountType));
  add(
    `accounts ${accounts.length}: ${counted(kinds) || "none"}; ${
      counted(accounts.map((a) => `approved=${approval(a.authorized)}`)) || "none"
    }; with admin rights ${accounts.filter((a) => a.isAdmin).length}; demo visitors ${
      accounts.filter((a) => a.isDemoVisitor).length
    }`,
  );
  const spaces = new Set(patients.map((p) => p.demoSpace).filter((s): s is string => !!s));
  add(
    `patients ${patients.length}: in no demo space ${
      patients.filter((p) => !p.demoSpace).length
    }, in ${spaces.size} demo spaces ${patients.filter((p) => !!p.demoSpace).length}`,
  );
  add(
    `charts held ${accounts.reduce((n, a) => n + a.held.length, 0)}: ${
      counted(accounts.flatMap((a) => a.held.map((h) => h.reason))) || "none"
    }`,
  );

  for (const account of accounts) {
    add(
      `account ${account.id} kind=${kindOf(account.accountType)} approved=${approval(
        account.authorized,
      )} admin=${account.isAdmin ? "yes" : "no"} space=${account.demoSpace ?? "-"} visitor=${
        account.isDemoVisitor ? "yes" : "no"
      } specialties=${account.specialties.length} scope=${account.scopeKept ?? "-"} wanted=${
        account.scopeWanted ?? "-"
      }`,
    );

    const held = [...account.held].sort((a, b) => (a.patientId < b.patientId ? -1 : 1));
    add(
      `  held ${held.length}: ${counted(held.map((h) => h.reason)) || "none"}; digest ${digest(
        held.map((h) => `${h.patientId} ${h.reason}`),
      )}`,
    );
    if (!options.summary) for (const h of held) add(`    ${h.patientId} ${h.reason}`);

    for (const b of [...account.buckets].sort((x, y) => (x.bucket < y.bucket ? -1 : x.bucket > y.bucket ? 1 : 0))) {
      if (b.values === null) add(`  bucket ${b.bucket}: did not run`);
      else if (b.values.length > 0) add(`  bucket ${b.bucket}: ${b.values.length}, digest ${digest(b.values)}`);
    }

    // What the chart rule answers when this account asks for each patient's chart.
    if (account.authorized !== true) {
      add("  rule: no session (not approved)");
      continue;
    }
    const viewer = {
      userId: account.id,
      email: account.email,
      accountType: account.accountType,
      isAdmin: account.isAdmin,
      doctorSpecialty: account.specialties,
      demoSpace: account.demoSpace,
    };
    const verdicts: { patientId: string; verdict: string }[] = [];
    let outside = 0;
    for (const patient of patients) {
      if (!inSameDemoSpace(viewer, patient.demoSpace)) {
        outside += 1;
        continue;
      }
      const result = chartAccessFor(viewer, patient);
      verdicts.push({ patientId: patient.id, verdict: `${result.allowed ? "opens" : "refused"}:${result.reason}` });
    }
    add(
      `  rule ${verdicts.length}: ${counted(verdicts.map((v) => v.verdict)) || "none"}; outside its space ${outside}; digest ${digest(
        verdicts.map((v) => `${v.patientId} ${v.verdict}`),
      )}`,
    );
    const uniform = new Set(verdicts.map((v) => v.verdict)).size <= 1;
    if (!options.summary && !uniform) for (const v of verdicts) add(`    ${v.patientId} ${v.verdict}`);
  }

  add(`# compared lines: ${lines.filter((l) => !l.startsWith("#")).length}`);
  add(`digest ${digest([lines.filter((l) => !l.startsWith("#")).join("\n")])}`);
  return lines;
}
