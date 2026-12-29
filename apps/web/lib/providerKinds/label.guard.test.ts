// A kind of care provider is a label and never a right (docs/features/clinician-roles, "What a
// kind is, and is not"; the work order docs/features/specialties-and-demo-entry, phase K1).
//
// Whoever reads a kind or a stage has to name it: the columns `provider_kind_id`,
// `provider_kind_other`, `training_stage` and `prescriber_kind`, the table `provider_kinds`, or
// their names in code. This test reads the text of the files (comments included, so a note
// about kinds in a rule's file fails it too) and holds three things:
//
//   1. The files that decide who may open a chart, what a phone is sent, who may prescribe,
//      who may add to an anesthesia record, who is signed in and what a demo allows never
//      name one. No SQL file does, but the two that make the table and its rows.
//   2. Every other source file that names one is on the list below, with what it does with
//      it. A new reader fails the test until someone adds it here, where a reviewer sees it.
//   3. The file that writes the built-in rows holds rows only: no function, no trigger.
//
// What it cannot see: nothing. A query that returns whole rows of `users` carries the three
// columns without naming them, but code that then looks at one has to name it.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..");
const REPO = join(WEB, "..", "..");
const NAMES_A_KIND = /provider_?kind|training_?stage|prescriber_?kind/i;
const SKIP_DIRS = new Set(["node_modules", ".next", "public", "coverage", "dist", "build", "ios", "android"]);
const isTest = (file: string) => /\.(test|spec)\.[a-z]+$/.test(file) || file.includes("/__tests__/") || file.includes("/testing/");

function filesUnder(dir: string, pattern: RegExp, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  if (statSync(dir).isFile()) return pattern.test(dir) ? [...out, dir] : out;
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) filesUnder(full, pattern, out);
    else if (pattern.test(name)) out.push(full);
  }
  return out;
}
const rel = (file: string) => relative(REPO, file);
const naming = (files: string[]) => files.filter((file) => NAMES_A_KIND.test(readFileSync(file, "utf8"))).map(rel).sort();

/** Where rights are decided: none of these may name a kind or a stage. */
const RIGHTS: Array<{ what: string; path: string; pattern?: RegExp; atLeast: number }> = [
  { what: "the chart rule in the shared package", path: "packages/shared/src/care-team", atLeast: 8 },
  { what: "the anesthesia record's rules (who may add, sign, amend)", path: "packages/shared/src/anesthesia", atLeast: 20 },
  { what: "who may prescribe", path: "packages/shared/src/medications", atLeast: 2 },
  { what: "the stored account words", path: "packages/shared/src/user/accountTypes.ts", atLeast: 1 },
  { what: "chart access on the server", path: "apps/web/lib/patient", pattern: /^chartAccess.*\.ts$|\/chartAccess[^/]*\.ts$/, atLeast: 4 },
  { what: "the prescriber of an order", path: "apps/web/lib/rx", atLeast: 2 },
  { what: "the order routes", path: "apps/web/app/api/patient/[id]/medications", atLeast: 3 },
  { what: "the anesthesia record on the server", path: "apps/web/lib/anesthesia", atLeast: 5 },
  { what: "the session", path: "apps/web/lib/dal.ts", atLeast: 1 },
  { what: "sign-in", path: "apps/web/lib/auth.ts", atLeast: 1 },
  { what: "web sessions", path: "apps/web/lib/webSessions.ts", atLeast: 1 },
  { what: "phone sessions", path: "apps/web/lib/mobileSession.ts", atLeast: 1 },
  { what: "session tokens", path: "apps/web/lib/sessionToken.ts", atLeast: 1 },
  { what: "the request gate", path: "apps/web/proxy.ts", atLeast: 1 },
  { what: "the demo's policy", path: "apps/web/lib/demo/policy.ts", atLeast: 1 },
  { what: "what a phone is sent", path: "apps/powersync-server/config", pattern: /\.ya?ml$/, atLeast: 1 },
  { what: "the phone's own tables", path: "apps/mobile/src/db", atLeast: 3 },
];

/**
 * Every other source file that names a kind or a stage, and what it does with it. None of
 * them answers "may this person…?": the routes below decide who may SET a kind before they
 * look at one, from the session's admin flag, as providerKinds.db.test.ts holds row by row.
 */
const MAY_NAME_A_KIND: Record<string, string> = {
  // The tables.
  "apps/web/db/schema/providerKinds.ts": "The catalogue table.",
  "apps/web/db/schema/users.ts": "The three columns on an account, and their checks.",
  "apps/web/db/schema/patients.ts": "rx_orders.prescriber_kind: the words shown that day; written by no route yet.",
  "apps/web/db/schema/medOrders.ts": "med_orders.prescriber_kind: the same.",
  "apps/web/db/schema/userProfileUpdateRequests.ts": "The two fields a change request can name.",
  "apps/web/db/schema/index.ts": "Exports the table; the relation from an account to its kind.",
  "apps/web/scripts/check-migrations.ts": "Applies the file of built-in rows on a fresh install.",
  // The label: what an account holds, whether it may be given what was sent, the write.
  "packages/shared/src/user/providerKinds.ts": "The rules and the words, shared with the forms to come.",
  "packages/shared/src/user/profileChanges.ts": "A log line's label and text for the two fields.",
  "packages/shared/src/user/index.ts": "Exports the rules.",
  "packages/shared/src/user/profileLog.ts": "A log line reads a kind and a stage in words.",
  "apps/web/lib/providerKinds/builtin.ts": "The built-in rows, for code and tests.",
  "apps/web/lib/providerKinds/statement.ts": "Reads the catalogue and an account's kind; checks; builds the write.",
  "apps/web/lib/profile/adminGatedChanges.ts": "The type of a field a request can name, for its log entry.",
  "apps/web/lib/profileUpdateHelpers.ts": "The two fields' names in a notice about a request.",
  // The routes that accept a kind and a stage.
  "apps/web/app/api/auth/signup/route.ts": "A new account states its kind; an admin's approval of the account accepts it.",
  "apps/web/app/api/admin/POST/create-user/route.ts": "An admin states it for an account they create.",
  "apps/web/app/api/user/[id]/route.ts": "The profile answers the three fields; an admin sets them.",
  "apps/web/app/api/profile-update-requests/route.ts": "A person asks for a change of their own.",
  "apps/web/app/api/admin/profile-update-requests/[requestId]/route.ts": "An admin approves or declines it.",
  "apps/web/lib/accountWords.allow.ts": "Names the file of built-in kinds: one kind's name is also a stored account word.",
  "apps/web/lib/clinicianWord.allow.ts": "The same, for the guard on the words staff read.",
  // A reader that only shows the label.
  "apps/web/lib/anesthesia-settings/team.ts":
    "The team of a mission's Anesthesia settings page: answers each member's level as words on a line. Decides nothing.",
  // Copies of the data.
  "apps/web/lib/backup/tables.ts": "The catalogue is in a server backup.",
  "apps/web/lib/backup/columnMaps.ts": "The columns a backup holds, and the order tables land in.",
  "apps/web/lib/backup/restoreService.ts": "The kinds come with the people, and a restore never empties them.",
  "apps/web/lib/demo/resetPlan.ts": "A demo reset keeps the built-in rows.",
  "apps/web/lib/testAccounts/removalPlan.ts": "Removing test accounts leaves the built-in rows alone.",
  "apps/web/lib/demo/seed.ts": "Seeded staff state a kind.",
  "apps/web/lib/demo/visitors.ts": "A visitor's own account states none.",
};

describe("a kind of care provider is a label, never a right", () => {
  test("no file that decides a right names a kind or a stage", () => {
    for (const place of RIGHTS) {
      const files = filesUnder(join(REPO, place.path), place.pattern ?? /\.(ts|tsx|sql|ya?ml)$/);
      // The place is still there and still read: a moved file must not empty the check.
      expect(`${place.path}: ${files.length >= place.atLeast ? "read" : `only ${files.length} files`}`).toBe(`${place.path}: read`);
      expect(`${place.what}: ${JSON.stringify(naming(files))}`).toBe(`${place.what}: []`);
    }
  });

  test("no SQL names one but the migration that made the table and the file of its rows", () => {
    const migrations = join(WEB, "db", "migrations");
    const sqlFiles = filesUnder(migrations, /\.sql$/);
    expect(sqlFiles.length).toBeGreaterThan(90);
    const found = naming(sqlFiles).map((file) => file.replace("apps/web/db/migrations/", ""));
    expect(found.map((file) => file.replace(/^\d{4}_/, "NNNN_"))).toEqual(["NNNN_provider_kinds.sql", "provider_kinds.sql"]);
    // The chart rule, the sync scope and the stored account words in particular.
    for (const name of ["chart_sync_scope.sql", "account_words.sql", "specialties.sql", "demo_spaces.sql"]) {
      expect(`${name}: ${NAMES_A_KIND.test(readFileSync(join(migrations, name), "utf8"))}`).toBe(`${name}: false`);
    }
  });

  test("neither file makes a function, a trigger, a rule or a policy, or writes another table", () => {
    const migrations = join(WEB, "db", "migrations");
    const made = readdirSync(migrations).filter((name) => /^\d{4}_provider_kinds\.sql$/.test(name));
    expect(made.length).toBe(1);
    for (const name of [made[0], "provider_kinds.sql"]) {
      const code = readFileSync(join(migrations, name), "utf8")
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n");
      expect(`${name}: ${/\b(FUNCTION|TRIGGER|RULE|POLICY|GRANT|PROCEDURE)\b/i.test(code)}`).toBe(`${name}: false`);
      expect(`${name}: ${/\b(UPDATE|DELETE\s+FROM|TRUNCATE|DROP)\b(?! no action)/i.test(code)}`).toBe(`${name}: false`);
      const written = [...code.matchAll(/INSERT INTO "(\w+)"/g)].map((m) => m[1]);
      expect(`${name}: ${[...new Set(written)].join(",")}`).toBe(`${name}: provider_kinds`);
    }
  });

  test("the baseline holds them as columns and checks only: it has no function to read them", () => {
    const baseline = readFileSync(join(WEB, "db", "baseline", "schema.sql"), "utf8");
    expect(NAMES_A_KIND.test(baseline)).toBe(true);
    expect(/CREATE (OR REPLACE )?(FUNCTION|TRIGGER)/i.test(baseline)).toBe(false);
  });

  test("every other source file that names one is on the list, and the list has no stale entry", () => {
    const roots = [
      ...["app", "lib", "db/schema", "scripts", "components", "hooks", "stores", "utils", "types", "data"].map((dir) => join(WEB, dir)),
      join(WEB, "proxy.ts"),
      join(WEB, "instrumentation.ts"),
      join(REPO, "packages", "shared", "src"),
      join(REPO, "apps", "mobile", "src"),
      join(REPO, "apps", "notifications-server"),
      join(REPO, "apps", "powersync-server"),
    ];
    const all = roots.flatMap((root) => filesUnder(root, /\.(ts|tsx|js|mjs|go|sql|ya?ml)$/)).filter((file) => !isTest(file));
    expect(all.length).toBeGreaterThan(2000);
    expect(naming(all)).toEqual(Object.keys(MAY_NAME_A_KIND).sort());
  });

  test("no screen names one yet: nothing asks, and nothing shows a kind", () => {
    const screens = Object.keys(MAY_NAME_A_KIND).filter(
      (file) => file.endsWith(".tsx") || file.startsWith("apps/web/components/") || file.startsWith("apps/mobile/"),
    );
    expect(screens).toEqual([]);
  });
});

// No screen, notice, e-mail, export or docs page says "licensed", "verified", "certified" or
// "qualified to" about a person (the proposal's rule): the app records what a person states
// and an admin accepts, and never that anyone looked at a document. "Qualified" alone is the
// name of a stage the person chose.
describe("what this phase adds never says that anyone was checked", () => {
  const BANNED = /licen[sc]ed|verified|certified|qualified to/i;
  const WHOLE_FILES = [
    "packages/shared/src/user/providerKinds.ts",
    "apps/web/lib/providerKinds/builtin.ts",
    "apps/web/lib/providerKinds/statement.ts",
    "apps/web/db/schema/providerKinds.ts",
    "apps/web/db/migrations/provider_kinds.sql",
  ];

  test("the new files, comments included", () => {
    const migrations = join(WEB, "db", "migrations");
    const made = readdirSync(migrations).filter((name) => /^\d{4}_provider_kinds\.sql$/.test(name));
    for (const file of [...WHOLE_FILES, ...made.map((name) => `apps/web/db/migrations/${name}`)]) {
      const lines = readFileSync(join(REPO, file), "utf8").split("\n");
      const found = lines.filter((line) => BANNED.test(line));
      expect(`${file}: ${JSON.stringify(found)}`).toBe(`${file}: []`);
    }
  });

  test("in every other file, each line about a kind and the lines around it", () => {
    for (const file of Object.keys(MAY_NAME_A_KIND).filter((name) => !WHOLE_FILES.includes(name))) {
      const lines = readFileSync(join(REPO, file), "utf8").split("\n");
      const found: string[] = [];
      lines.forEach((line, at) => {
        if (!NAMES_A_KIND.test(line)) return;
        for (const near of lines.slice(Math.max(0, at - 3), at + 4)) if (BANNED.test(near)) found.push(near.trim());
      });
      expect(`${file}: ${JSON.stringify([...new Set(found)])}`).toBe(`${file}: []`);
    }
  });

  test("the sentences a person is answered with", async () => {
    const { PROVIDER_KIND_MESSAGES, PROVIDER_KIND_NEEDS_ADMIN, PROVIDER_KIND_NOT_STATED, PROVIDER_KIND_FIELD_LABELS } = await import(
      "@firstline/shared/user"
    );
    const { BUILTIN_PROVIDER_KINDS } = await import("./builtin");
    const texts = [
      ...Object.values(PROVIDER_KIND_MESSAGES).map((message) => (typeof message === "function" ? message("Nurse", "Triage") : message)),
      PROVIDER_KIND_NEEDS_ADMIN,
      PROVIDER_KIND_NOT_STATED,
      ...Object.values(PROVIDER_KIND_FIELD_LABELS),
      ...BUILTIN_PROVIDER_KINDS.map((kind) => kind.name),
    ];
    expect(texts.length).toBeGreaterThan(18);
    for (const text of texts) {
      expect(`${text}: ${BANNED.test(text)}`).toBe(`${text}: false`);
      // One sentence: no line break, no second sentence.
      expect(`${text}: ${/\n/.test(text)}`).toBe(`${text}: false`);
    }
  });
});

