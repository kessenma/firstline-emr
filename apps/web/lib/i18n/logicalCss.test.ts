// apps/web/lib/i18n/logicalCss.test.ts
//
// The CSS step that mirrors the web for right-to-left screens (docs/features/languages, D9),
// and the switch in front of it and of the build-time marker: with UI_LANGUAGES=en the
// build configs add nothing; unset, they add both (on by default).
import { describe, expect, test } from "bun:test";
import { spawnSync } from "child_process";
import { join, resolve } from "path";
import postcss from "postcss";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const logicalCss = require("./logicalCss.cjs");

const WEB = resolve(import.meta.dir, "../..");
const run = (css: string) => postcss([logicalCss()]).process(css, { from: undefined }).css;

describe("logical CSS step", () => {
  // The selectors are plain letters on purpose. Tailwind reads every file under apps/web,
  // tests too: a selector spelled like one of its classes would be added to the app's
  // stylesheet and change the build.
  test("left and right become start and end", () => {
    const rows: [string, string][] = [
      [".a{margin-left:.5rem}", ".a{margin-inline-start:.5rem}"],
      [".a{padding-right:1rem}", ".a{padding-inline-end:1rem}"],
      [".a{left:0}", ".a{inset-inline-start:0}"],
      [".a{right:.5rem}", ".a{inset-inline-end:.5rem}"],
      [".a{text-align:left}", ".a{text-align:start}"],
      [".a{text-align:right}", ".a{text-align:end}"],
      [".a{border-left-width:1px;border-left-style:solid}", ".a{border-inline-start-width:1px;border-inline-start-style:solid}"],
      [".a{border-top-left-radius:4px;border-bottom-left-radius:4px}", ".a{border-start-start-radius:4px;border-end-start-radius:4px}"],
      [".a{border-top-right-radius:4px}", ".a{border-start-end-radius:4px}"],
      ["@media (min-width:640px){.a{margin-left:1rem}}", "@media (min-width:640px){.a{margin-inline-start:1rem}}"],
    ];
    for (const [before, after] of rows) expect(run(before)).toBe(after);
  });

  test("what must stay physical stays: centring, keyframes, the opt-out, everything else", () => {
    const same = [
      ".a{left:50%}",
      ".a{right:50%}",
      ".a{left:calc(1/2*100%)}",
      "@keyframes k{from{left:-100%;margin-left:0}to{left:0}}",
      "@-webkit-keyframes k{from{left:-100%}to{left:0}}",
      ".physical{margin-left:1rem;text-align:left}",
      ".a .physical.b{margin-left:.5rem}",
      "[data-physical]{left:0}",
      ".a{margin-inline:.5rem}",
      ".a{text-align:center}",
      ".a{top:0;bottom:0}",
      ".a{transform:translateX(-50%)}",
      ".a{float:left}",
    ];
    for (const css of same) expect(run(css)).toBe(css);
  });

  test("on the real stylesheet shape: same number of declarations, none lost", () => {
    const css = ".a{margin-left:1px;color:red}.b{left:50%;right:0}.c{text-align:left}@keyframes k{to{left:0}}";
    const out = run(css);
    expect(out.match(/:/g)?.length).toBe(css.match(/:/g)?.length);
    expect(out).toBe(".a{margin-inline-start:1px;color:red}.b{left:50%;inset-inline-end:0}.c{text-align:start}@keyframes k{to{left:0}}");
  });
});

/** Loads a build config in a fresh process with the given UI_LANGUAGES and prints what it holds. */
function loadConfigs(setting: string | undefined): { postcss: string[]; turbopack: string[]; webpackRules: number; loaded: string[] } {
  const script = `
    const Module = require("module");
    const loaded = [];
    const load = Module._load;
    Module._load = function (request) { if (/i18n-tools/.test(request)) loaded.push(request.replace(/^.*i18n-tools/, "i18n-tools")); return load.apply(this, arguments); };
    const postcss = require(${JSON.stringify(join(WEB, "postcss.config.js"))});
    import(${JSON.stringify(join(WEB, "next.config.mjs"))}).then((m) => {
      const config = m.default;
      const rules = [];
      config.webpack({ module: { rules }, experiments: {} }, { isServer: false });
      console.log(JSON.stringify({ postcss: Object.keys(postcss.plugins), turbopack: Object.keys(config.turbopack.rules), webpackRules: rules.length, loaded }));
    });`;
  const env: Record<string, string> = { PATH: process.env.PATH ?? "" };
  if (setting !== undefined) env.UI_LANGUAGES = setting;
  const out = spawnSync(process.execPath, ["-e", script], { cwd: WEB, env: env as NodeJS.ProcessEnv, encoding: "utf8" });
  if (out.status !== 0) throw new Error(out.stderr);
  return JSON.parse(out.stdout.trim().split("\n").pop() as string);
}

describe("the UI_LANGUAGES switch in the build configs", () => {
  test("English only: no rule, no plugin, and the marker is not even loaded", () => {
    for (const setting of ["en", " EN "]) {
      const got = loadConfigs(setting);
      expect(got.postcss).toEqual(["@tailwindcss/postcss"]);
      expect(got.turbopack).toEqual(["*.svg"]);
      expect(got.webpackRules).toBe(1);
      expect(got.loaded.filter((l) => /automark/.test(l))).toEqual([]);
    }
  });

  test("unset or empty: every language, the default (staff-side-to-main.md)", () => {
    for (const setting of [undefined, "", "  "]) {
      const got = loadConfigs(setting);
      expect(got.postcss).toEqual(["@tailwindcss/postcss", join(WEB, "lib/i18n/logicalCss.cjs")]);
      expect(got.turbopack).toEqual(["*.svg", "*.tsx", "*.ts"]);
      expect(got.webpackRules).toBe(2);
    }
  });

  test("a language besides English: the marker in both bundlers and the CSS step", () => {
    for (const setting of ["en,ar", "de", "en, ar, de"]) {
      const got = loadConfigs(setting);
      // By its full path: the bundler runs the config from its own build folder.
      expect(got.postcss).toEqual(["@tailwindcss/postcss", join(WEB, "lib/i18n/logicalCss.cjs")]);
      expect(got.turbopack).toEqual(["*.svg", "*.tsx", "*.ts"]);
      expect(got.webpackRules).toBe(2);
    }
  });

  test("a value that names no known language switches nothing on", () => {
    const got = loadConfigs("true");
    expect([got.postcss.length, got.turbopack.length, got.webpackRules]).toEqual([1, 1, 1]);
  });
});
