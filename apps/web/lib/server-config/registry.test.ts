// Keeps the server-config registry (packages/shared/src/server-config) in step
// with the code: every variable the web app reads is listed, and every listed
// variable is read by something.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, resolve } from "path";
import { CONFIG_VARS } from "@firstline/shared/server-config";

const WEB = resolve(import.meta.dir, "../..");
const REPO = resolve(WEB, "../..");

/** Read by tooling or dev scripts only; not server configuration. */
const NOT_CONFIG = new Set([
  "NODE_ENV", // listed, but also read everywhere by Next itself
  "NEXT_PHASE",
  "NEXT_RUNTIME", // set by Next for instrumentation.ts
  "DEMO_PASSWORD",
  "NEXT_PUBLIC_BASE_URL",
  // Read only by the build config (next.config.mjs) until the language picker comes; that PR
  // lists it in the registry, where admins see it (docs/features/languages, staff-side plan).
  "UI_LANGUAGES",
  "PGHOST",
  "PGUSER",
  "PGPASSWORD",
  "PGDATABASE",
  "PGSSLMODE",
  "PORT",
]);

function walk(dir: string, exts: string[], out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next" || name.startsWith(".")) continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, exts, out);
    else if (exts.some((e) => name.endsWith(e)) && !name.includes(".test.")) out.push(p);
  }
  return out;
}

const webFiles = walk(WEB, [".ts", ".tsx", ".js", ".mjs"]).filter(
  (p) => !p.startsWith(join(WEB, "scripts")),
);
const webSource = webFiles.map((p) => readFileSync(p, "utf8")).join("\n");
const goSource = walk(join(REPO, "apps/telegram-bots"), [".go"])
  .map((p) => readFileSync(p, "utf8"))
  .join("\n");
const composeSource = ["docker-compose.web.yml", "docker-compose.telegram-bots.yml", "docker-compose.yaml"]
  .map((f) => {
    try {
      return readFileSync(join(REPO, f), "utf8");
    } catch {
      return "";
    }
  })
  .join("\n");
const migrateScript = readFileSync(join(WEB, "scripts/check-migrations.ts"), "utf8");

describe("server-config registry", () => {
  test("every variable the web app reads is in the registry", () => {
    const read = new Set(
      [...webSource.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)].map((m) => m[1]),
    );
    const listed = new Set(CONFIG_VARS.map((v) => v.name));
    const missing = [...read].filter((n) => !listed.has(n) && !NOT_CONFIG.has(n)).sort();
    expect(missing).toEqual([]);
  });

  test("every registry variable is read by the service it names", () => {
    const unread: string[] = [];
    for (const v of CONFIG_VARS) {
      const re = new RegExp(`\\b${v.name}\\b`);
      const found =
        (v.services.includes("web") && re.test(webSource)) ||
        (v.services.includes("telegram-bots") && re.test(goSource)) ||
        (v.services.includes("migrate") && re.test(migrateScript)) ||
        // Read by a library (NextAuth) or only wired in compose (ports).
        (["NEXTAUTH_URL_INTERNAL", "PORT_ENV"].includes(v.name) && re.test(composeSource));
      if (!found) unread.push(v.name);
    }
    expect(unread).toEqual([]);
  });
});
