import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addressProblem, dockerLines, recipeLines, RECIPE_SETTINGS, screenSteps, siteAddressOf, sqlLines } from "./recipe";

const PLAN = join(import.meta.dir, "../../../../docs/features/openemr-compatibility/phases/phase-8-cli.md");

describe("siteAddressOf", () => {
  test("the stored FHIR base, the site, or a bare host → OpenEMR's own address", () => {
    expect(siteAddressOf("https://openemr.example.org/apis/default/fhir")).toBe("https://openemr.example.org");
    expect(siteAddressOf("https://openemr.example.org/")).toBe("https://openemr.example.org");
    expect(siteAddressOf("openemr.example.org")).toBe("https://openemr.example.org");
    expect(siteAddressOf("https://localhost:9380/apis/default/fhir")).toBe("https://localhost:9380");
    expect(siteAddressOf("https://example.org/emr/apis/default")).toBe("https://example.org/emr");
    expect(siteAddressOf("https://example.org/emr?x=1#y")).toBe("https://example.org/emr");
  });
  test("not an http(s) address, or one with a login in it → null", () => {
    expect(siteAddressOf("ftp://example.org")).toBeNull();
    expect(siteAddressOf("")).toBeNull();
    expect(siteAddressOf("https://user:pw@example.org")).toBeNull();
  });
});

describe("addressProblem", () => {
  test("plain addresses pass; quotes, spaces, $ and friends are refused (it goes into SQL and sh)", () => {
    expect(addressProblem("https://openemr.example.org")).toBeNull();
    expect(addressProblem("http://localhost:8380/emr")).toBeNull();
    for (const bad of ["https://a.example.org'; DROP", "https://a b", "https://a$(x)", "https://a`x`", "https://a\\b", "https://a?x", "https://a#x", "https://u@a", "ftp://a"]) {
      expect(addressProblem(bad)).not.toBeNull();
    }
  });
});

describe("the printed recipe", () => {
  test("its Docker lines and SQL are the plan's, word for word", () => {
    const plan = readFileSync(PLAN, "utf8");
    for (const l of [...dockerLines("https://openemr.example.org"), ...sqlLines("https://openemr.example.org")]) {
      expect(plan).toContain(l);
    }
  });

  test("touches only the four settings, and only the globals table", () => {
    const text = [...dockerLines("https://openemr.example.org"), ...sqlLines("https://openemr.example.org")].join("\n");
    const names = new Set([...text.matchAll(/OPENEMR_SETTING_(\w+)|'(\w+)'/g)].map((m) => m[1] ?? m[2]).filter((n) => n !== "1"));
    expect([...names].sort()).toEqual([...RECIPE_SETTINGS].sort());
    const tables = [...text.matchAll(/\b(?:UPDATE|FROM|INTO|TABLE)\s+(\w+)/gi)].map((m) => m[1]);
    expect(new Set(tables)).toEqual(new Set(["globals"]));
  });

  test("all, --docker, --sql", () => {
    const base = { address: "https://openemr.example.org", connected: true, clients: { pull: "pull-made-up", send: "send-made-up" } };
    const all = recipeLines({ ...base, part: "all" }).join("\n");
    expect(all).toContain("OPENEMR_SETTING_rest_api: 1");
    expect(all).toContain("UPDATE globals");
    expect(all).toContain('Edit "Firstline (pull)" (client id pull-made-up) → Enable Client');
    expect(all).toContain("user/prescription.crds");
    expect(all).toContain("recipe --script");
    const docker = recipeLines({ ...base, part: "docker" }).join("\n");
    expect(docker).toContain("OPENEMR_SETTING_site_addr_oath: 'https://openemr.example.org'");
    expect(docker).not.toContain("UPDATE");
    const sql = recipeLines({ ...base, part: "sql" }).join("\n");
    expect(sql).toContain("UPDATE globals");
    expect(sql).not.toContain("OPENEMR_SETTING_");
  });

  test("not connected: the placeholder is named, and connect comes before enabling the clients", () => {
    const text = recipeLines({ address: "https://openemr.example.org", part: "all", connected: false, placeholder: true }).join("\n");
    expect(text).toContain("No OpenEMR is connected yet");
    expect(text.indexOf("firstline openemr connect")).toBeLessThan(text.indexOf("Enable Client"));
    expect(screenSteps({ first: 1, connected: true, address: "x" }).join("\n")).not.toContain("connect x");
  });
});
