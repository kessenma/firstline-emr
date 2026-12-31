// Run with `pnpm --filter docs test` (bun). The docs site copies the module names instead of
// importing @firstline/shared; this test is the only place that reads the shared list, so a
// module added, renamed or retitled there fails here until lib/modules.ts is updated.
import { describe, expect, test } from "bun:test";
import { MODULES } from "../../../packages/shared/src/modules/index";
import { DOCS_MODULES, getModules, modulesFrontmatterErrors } from "./modules";

describe("docs module list", () => {
  test("matches packages/shared/src/modules/index.ts (keys, titles, order)", () => {
    const shared = MODULES.map((m) => ({ key: m.key, title: m.title }));
    expect(DOCS_MODULES.map((m) => ({ ...m }))).toEqual(shared);
  });
});

describe("modules: frontmatter", () => {
  test("missing or a list of known keys is fine", () => {
    expect(modulesFrontmatterErrors(undefined)).toEqual([]);
    expect(modulesFrontmatterErrors(["surgery"])).toEqual([]);
    expect(modulesFrontmatterErrors(["surgery", "anesthesia_record"])).toEqual([]);
  });

  test("an unknown key, a duplicate or a non-list is an error", () => {
    expect(modulesFrontmatterErrors(["surgical"])[0]).toContain('unknown module "surgical"');
    expect(modulesFrontmatterErrors(["surgery", "surgery"])[0]).toContain("listed twice");
    expect(modulesFrontmatterErrors("surgery")[0]).toContain("must be a list");
  });

  test("getModules keeps known keys in list order", () => {
    expect(getModules({ modules: ["anesthesia_record", "surgery"] })).toEqual([
      "surgery",
      "anesthesia_record",
    ]);
    expect(getModules({})).toEqual([]);
  });
});
