// apps/web/lib/authDemoProvider.test.ts
//
// The "demo" sign-in provider is an addition next to the normal sign-in, never a change to it
// (docs/features/demo-mode-contract.md, section 2): an organization's server gets the options
// without it, a demo gets the same options plus one provider, and that provider refuses for
// itself anywhere that isn't a demo.
import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NextAuthOptions } from "next-auth";
import { setDemoMarkerLookupForTests } from "@/lib/demo/config";
import { DEMO_CHOICE_FIELDS } from "@/lib/demo/entryChoice";

// Other test files replace "@/lib/auth" for the whole run (bun's mock.module). The real module
// is loaded under another specifier, which the mock doesn't replace (as lib/testing/dalStandIn.ts
// does for the session checks).
let authOptions: NextAuthOptions;
let withDemoProvider: (options: NextAuthOptions) => NextAuthOptions;
beforeAll(async () => {
  const real = await import(`${new URL("./auth.ts", import.meta.url).pathname}?real`);
  ({ authOptions, withDemoProvider } = real as typeof import("@/lib/auth"));
});

type Provider = { id?: string; options?: { id?: string; credentials?: object; authorize?: Function } };
const idOf = (provider: unknown) => (provider as Provider).options?.id ?? (provider as Provider).id;

let savedMode: string | undefined;
let lookups = 0;

beforeEach(() => {
  savedMode = process.env.DEMO_MODE;
});
afterEach(() => {
  if (savedMode === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedMode;
  setDemoMarkerLookupForTests(null);
});

describe("the demo sign-in provider", () => {
  test("the normal options don't have it", () => {
    expect(authOptions.providers.map(idOf)).not.toContain("demo");
  });

  test("with it, everything else is the very same: providers, callbacks, session, pages", () => {
    const withDemo = withDemoProvider(authOptions);
    expect(withDemo.providers.length).toBe(authOptions.providers.length + 1);
    authOptions.providers.forEach((provider, i) => expect(withDemo.providers[i]).toBe(provider));
    expect(idOf(withDemo.providers.at(-1))).toBe("demo");
    for (const key of Object.keys(authOptions) as Array<keyof typeof authOptions>) {
      if (key === "providers") continue;
      expect(withDemo[key]).toBe(authOptions[key]);
    }
    expect(Object.keys(withDemo).sort()).toEqual(Object.keys(authOptions).sort());
    // The options an organization's server uses are not touched by building the demo's.
    expect(authOptions.providers.map(idOf)).not.toContain("demo");
  });

  test("it takes the entry's four fields and no other", () => {
    const demo = withDemoProvider(authOptions).providers.at(-1) as Provider;
    expect(Object.keys(demo.options?.credentials ?? {}).sort()).toEqual([...DEMO_CHOICE_FIELDS].sort());
  });

  test("it signs nobody in on a server that isn't a demo, whatever the form says", async () => {
    const demo = withDemoProvider(authOptions).providers.at(-1) as Provider;
    const authorize = demo.options!.authorize!;
    const forms = [
      { role: "admin" },
      { role: "doctor" },
      { role: "triage", adminRights: "true" },
      { role: "doctor", adminRights: "true", specialty: "Spine" },
      { resume: "true" },
      { role: "admin", demo: "true", DEMO_MODE: "true" },
    ];
    const lookup = async () => {
      lookups += 1;
      return true;
    };
    lookups = 0;
    delete process.env.DEMO_MODE;
    setDemoMarkerLookupForTests(lookup, () => {});
    for (const form of forms) expect(await authorize(form, { headers: {} })).toBeNull();
    expect(lookups).toBe(0);
    process.env.DEMO_MODE = "true";
    setDemoMarkerLookupForTests(async () => false, () => {});
    for (const form of forms) expect(await authorize(form, { headers: {} })).toBeNull();
  });

  test("the entry's choices are named in the demo provider only, not in the normal sign-in", () => {
    const source = readFileSync(join(import.meta.dir, "auth.ts"), "utf8");
    const at = source.indexOf("export function withDemoProvider");
    expect(at).toBeGreaterThan(0);
    const normal = source.slice(0, source.lastIndexOf("/**", at));
    for (const word of ["adminRights", "resume", "entryChoice", "authorizeDemoVisitor", "lib/demo/session"]) {
      expect(`${word}: ${normal.includes(word)}`).toBe(`${word}: false`);
    }
    expect(source.slice(at)).toContain("authorizeDemoVisitor");
  });
});
