// apps/web/lib/push/guard.test.ts
// lib/push is the only place that knows where the push services are
// (docs/features/push-gateway/plan.md, Phase 0). This reads every source file of the web
// app with the TypeScript parser and fails when a push service's address or setting
// appears outside lib/push in code: strings, template parts, JSX text and names. Comments
// don't count.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const webRoot = join(import.meta.dir, "..", "..");

const WATCHED = [
  "NOTIFICATIONS_SERVER_URL",
  "GORUSH_URL",
  "notifications-server:8080",
  "/api/push/",
  // The gateway's settings (Phase 2): read only through pushGatewayConfig().
  "PUSH_GATEWAY_",
];

/** Code that may still name one, with how often and why. */
const ALLOWED: { file: string; text: string; count: number; why: string }[] = [
  {
    file: "components/adminDashboard/sections/notifications/push-monitor/PushMonitorDetailsTab.tsx",
    text: "/api/push/",
    count: 2,
    why: "the old monitor page lists the notifications server's routes as text; Phase 3 replaces it",
  },
  {
    file: "components/adminDashboard/sections/notifications/PushGatewayCard.tsx",
    text: "PUSH_GATEWAY_",
    count: 2,
    why: "the Push card tells the admin which env setting turned push on or holds the key",
  },
];

const SKIP_DIRS = new Set(["node_modules", ".next", ".turbo", "out", "public"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return SKIP_DIRS.has(e.name) || e.name.startsWith(".") ? [] : sourceFiles(p);
    if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(e.name) || /\.test\.[jt]sx?$/.test(e.name)) return [];
    return [p];
  });
}

/** Every piece of code text a reader of the file would see as code (not comments). */
function codeTexts(fileName: string, source: string): string[] {
  const kind = /\.(tsx|jsx)$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, kind);
  const out: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      out.push(node.text);
    } else if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
      out.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return out;
}

function countWatched(fileName: string, source: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const text of codeTexts(fileName, source)) {
    for (const w of WATCHED) {
      const n = text.split(w).length - 1;
      if (n > 0) counts.set(w, (counts.get(w) ?? 0) + n);
    }
  }
  return counts;
}

describe("push service addresses stay in lib/push", () => {
  const found: { file: string; text: string; count: number }[] = [];
  for (const path of sourceFiles(webRoot)) {
    const file = relative(webRoot, path);
    if (file.startsWith("lib/push/")) continue;
    for (const [text, count] of countWatched(file, readFileSync(path, "utf8"))) {
      found.push({ file, text, count });
    }
  }

  test("the scan reads the app (sanity check)", () => {
    expect(sourceFiles(webRoot).length).toBeGreaterThan(500);
    // lib/push itself names them, so the reader does find them.
    const inside = countWatched("gateway.ts", readFileSync(join(import.meta.dir, "gateway.ts"), "utf8"));
    expect(inside.get("/api/push/") ?? 0).toBeGreaterThan(0);
  });

  test("comments are not code", () => {
    const counts = countWatched("x.ts", "// GORUSH_URL\n/* /api/push/send */\nconst a = 1;\n");
    expect([...counts.keys()]).toEqual([]);
    const named = countWatched("x.ts", "const u = process.env.NOTIFICATIONS_SERVER_URL + `/api/push/x`;");
    expect(Object.fromEntries(named)).toEqual({ NOTIFICATIONS_SERVER_URL: 1, "/api/push/": 1 });
  });

  test("nothing outside lib/push names a push service, except the allow-list", () => {
    const unexpected = found.filter(
      (f) => !ALLOWED.some((a) => a.file === f.file && a.text === f.text && a.count === f.count),
    );
    expect(unexpected).toEqual([]);
  });

  test("every allow-list entry still matches (remove the ones that do not)", () => {
    const stale = ALLOWED.filter(
      (a) => !found.some((f) => f.file === a.file && f.text === a.text && f.count === a.count),
    );
    expect(stale).toEqual([]);
  });
});
