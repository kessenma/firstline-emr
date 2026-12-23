// The translation tool's files in this repository are what the code holds now
// (docs/features/languages/contract.md → Tests that keep it honest).
//
// The first test is the ratchet of plan D6: English text added on `main` makes it fail after
// the next merge, until someone runs
//   node packages/shared/i18n-tools/cli.cjs extract
// and commits what it wrote. That run adds the new texts to both review files as `new`.
import { describe, expect, test } from "bun:test";
import { existsSync } from "fs";
import { join } from "path";
/* eslint-disable @typescript-eslint/no-require-imports */
const repo = require("../../../i18n-tools/repo.cjs");
const english = require("../../../i18n-tools/english.cjs");
const { checkAll } = require("../../../i18n-tools/checks.cjs");
/* eslint-enable @typescript-eslint/no-require-imports */

// I18N_ROOT points the same tests at another checkout (a scratch copy with a string added).
const root: string = process.env.I18N_ROOT || repo.DEFAULT_ROOT;
// The shared package can be checked out without the apps (an image build): nothing to compare then.
const appsHere = existsSync(join(root, "apps/web")) && existsSync(join(root, "apps/mobile/src"));
const inRepo = appsHere ? test : test.skip;
const HOW = "Run `node packages/shared/i18n-tools/cli.cjs extract` and commit what it writes.";

describe("the list of English texts", () => {
  inRepo(
    "source.jsonl equals a fresh extract",
    () => {
      const fresh = repo.freshness(root);
      const show = (list: { message: string; refs: string[] }[]) => list.slice(0, 10).map((e) => `${JSON.stringify(e.message.slice(0, 60))} (${e.refs[0]})`);
      // Shown on failure: the texts the code holds that the list does not, and the other way round.
      expect({ how: HOW, new: show(fresh.added), gone: show(fresh.removed), classedDifferently: show(fresh.changed) }).toEqual({ how: HOW, new: [], gone: [], classedDifferently: [] });
      expect(fresh.entries.length).toBeGreaterThan(1000);
    },
    120_000,
  );

  inRepo(
    "the review files, the catalogs and the status file are in step with it",
    () => {
      const state = repo.load(root);
      const rowsByLang = { ar: state.review.ar.rows, de: state.review.de.rows };
      const rendered = repo.render(state.entries, rowsByLang, { ar: state.gone.ar.rows, de: state.gone.de.rows });
      for (const rel of Object.keys(rendered)) expect({ file: rel, upToDate: rendered[rel] === repo.read(root, rel) }).toEqual({ file: rel, upToDate: true });
      // Every text that is to be translated has its rows in both languages.
      const wanted = state.entries.filter((e: { skip?: string }) => !e.skip).length;
      expect(state.review.de.rows.length).toBeGreaterThanOrEqual(wanted);
      expect(state.review.ar.rows.length).toBeGreaterThanOrEqual(state.review.de.rows.length);
    },
    60_000,
  );
});

describe("check", () => {
  inRepo(
    "passes",
    () => {
      expect(checkAll(root).errors.slice(0, 20)).toEqual([]);
    },
    60_000,
  );
});

describe("marker on, marker off", () => {
  inRepo(
    "a sample of real files draws the same English text either way",
    () => {
      // Every eighth file the marker changes, in both apps (about 80 files, 900 marks).
      // All of them: `english.compareApps(root, 1)`.
      const result = english.compareApps(root, 8);
      expect(result.files).toBeGreaterThan(40);
      expect(result.differing).toEqual([]);
    },
    120_000,
  );
});
