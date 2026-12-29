// The generated file's shape and the apps' reader can't drift apart (whats-new-in-the-apps.md, W1):
// scripts/release/changelog.ts turns fixture.changelog.md into data, parseWhatsNew must read it
// unchanged, and fixture.json must be exactly that data. After changing the sample or the script,
// regenerate fixture.json from the repository root:
//
//   bun -e 'import {toWhatsNew} from "./scripts/release/changelog.ts"; import fs from "node:fs";
//     const w = toWhatsNew(fs.readFileSync("packages/shared/src/whatsNew/fixture.changelog.md", "utf8"));
//     w.about = JSON.parse(fs.readFileSync("packages/shared/src/whatsNew/fixture.json", "utf8")).about;
//     fs.writeFileSync("packages/shared/src/whatsNew/fixture.json", JSON.stringify(w, null, 2) + "\n")'

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkChangelog, GENERATED_PATH, toWhatsNew } from "../../../../scripts/release/changelog";
import fixture from "./fixture.json";
import { parseWhatsNew } from "./select";

const sample = readFileSync(join(import.meta.dir, "fixture.changelog.md"), "utf8");

describe("the generated file and parseWhatsNew", () => {
  test("the sample changelog is valid", () => {
    expect(checkChangelog(sample)).toEqual([]);
  });

  test("parseWhatsNew reads what the script writes, without dropping anything", () => {
    const generated = toWhatsNew(sample);
    const parsed = parseWhatsNew(JSON.parse(JSON.stringify(generated)));
    expect(parsed?.releases).toEqual(generated.releases);
  });

  test("fixture.json is the script's output for the sample", () => {
    expect(fixture.releases).toEqual(toWhatsNew(sample).releases as typeof fixture.releases);
  });

  test("the loaders import the file the script writes", () => {
    expect(GENERATED_PATH).toBe("packages/shared/src/whatsNew/whats-new.generated.json");
    const root = join(import.meta.dir, "../../../..");
    const pkg = JSON.parse(readFileSync(join(root, "packages/shared/package.json"), "utf8"));
    expect(pkg.exports["./whatsNew/whats-new.generated.json"]).toBe("./src/whatsNew/whats-new.generated.json");
    for (const loader of ["apps/web/lib/whatsNew/data.ts", "apps/mobile/src/whatsNew/data.ts"]) {
      expect(readFileSync(join(root, loader), "utf8")).toContain("@firstline/shared/whatsNew/whats-new.generated.json");
    }
  });
});
