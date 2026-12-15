// apps/web/db/journal.test.ts
//
// The deploy gate (scripts/check-migrations.ts) applies every journal entry whose `when` is
// later than the newest one a database has applied: a timestamp watermark, not a list. So a
// migration whose `when` is earlier than one listed before it is skipped for good on every
// server that already applied that one. That happens when branches that each made migrations
// are merged and their numbers moved (a later number with an older `when`). Checked here from
// 0053 on; the older history has known exceptions from before the gate existed.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATIONS = join(import.meta.dir, "migrations");
const journal = JSON.parse(readFileSync(join(MIGRATIONS, "meta", "_journal.json"), "utf8")) as {
  entries: Array<{ idx: number; tag: string; when: number }>;
};
const FIRST_CHECKED = 53;
// Numbered tags only ("0053_name"); a few early ones are dates ("2026_02_14_01_name").
const checked = journal.entries.filter(
  (e) => /^\d{4}_[a-z]/.test(e.tag) && Number(e.tag.slice(0, 4)) >= FIRST_CHECKED,
);

describe("migration journal", () => {
  test("from 0053 on, each migration is newer than the one listed before it", () => {
    const behind: string[] = [];
    for (let i = 1; i < checked.length; i++) {
      if (checked[i].when <= checked[i - 1].when) {
        behind.push(`${checked[i].tag} is older than ${checked[i - 1].tag}: give it a later \`when\``);
      }
    }
    expect(behind).toEqual([]);
  });

  test("numbers rise in journal order, and each entry has its SQL and snapshot", () => {
    expect(checked.length).toBeGreaterThan(0);
    for (let i = 1; i < checked.length; i++) {
      const prev = Number(checked[i - 1].tag.slice(0, 4));
      const cur = Number(checked[i].tag.slice(0, 4));
      expect(`${checked[i].tag}: ${cur > prev}`).toBe(`${checked[i].tag}: true`);
    }
    for (const e of checked) {
      expect(`${e.tag}.sql: ${existsSync(join(MIGRATIONS, `${e.tag}.sql`))}`).toBe(`${e.tag}.sql: true`);
      const snapshot = join(MIGRATIONS, "meta", `${e.tag.slice(0, 4)}_snapshot.json`);
      expect(`${e.tag} snapshot: ${existsSync(snapshot)}`).toBe(`${e.tag} snapshot: true`);
    }
  });
});
