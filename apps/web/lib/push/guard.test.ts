// apps/web/lib/push/guard.test.ts
// lib/push is the only place that knows where the push gateway is
// (docs/features/push-gateway/plan.md, Phase 0), and lib/telegramBots.ts the only place that
// knows where the telegram-bots container is. The old push path (the notifications server
// and Gorush, removed in Phase 4) is named nowhere. This reads every source file of the web
// app with the TypeScript parser: strings, template parts, JSX text and names. Comments
// don't count.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";

const webRoot = join(import.meta.dir, "..", "..");

const WATCHED = [
  // The gateway's settings (Phase 2): read only through pushGatewayConfig().
  "PUSH_GATEWAY_",
  "PUSH_TOPIC",
];

/** The old push path's names: in no file at all, lib/push included (plan Phase 4). */
const GONE = [
  "NOTIFICATIONS_SERVER_URL",
  "NOTIFICATIONS_PORT",
  "GORUSH",
  "gorush",
  "notifications-server",
  "/api/push/",
];

/** The telegram-bots container's address: only lib/telegramBots.ts names it. */
const BOTS = ["TELEGRAM_BOTS_URL", "telegram-bots:8080"];
const BOTS_FILE = "lib/telegramBots.ts";

/** Code that may still name one, with how often and why. */
const ALLOWED: { file: string; text: string; count: number; why: string }[] = [
  {
    file: "components/adminDashboard/sections/notifications/PushGatewayCard.tsx",
    text: "PUSH_GATEWAY_",
    count: 2,
    why: "the Push card tells the admin which env setting turned push on or holds the key",
  },
];

/**
 * Old names that must stay, with how often and why. The iPhone app's Push status tab
 * (apps/mobile PushMonitorPanel, in builds people have) still reads
 * /api/notifications/gorush-health, which now answers the push gateway's state; the demo has to
 * name that route to block it, like every route. Nothing here sends to the old path.
 */
const GONE_ALLOWED: { file: string; text: string; count: number; why: string }[] = [
  { file: "lib/demo/policy.ts", text: "gorush", count: 1, why: "the demo rule for the phone's old push status route" },
  {
    file: "lib/demo/adminSections.ts",
    text: "gorush",
    count: 1,
    why: "the demo part that hides the phone's Push status tab names its routes",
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

function countWatched(fileName: string, source: string, watched: string[] = WATCHED): Map<string, number> {
  const counts = new Map<string, number>();
  for (const text of codeTexts(fileName, source)) {
    for (const w of watched) {
      const n = text.split(w).length - 1;
      if (n > 0) counts.set(w, (counts.get(w) ?? 0) + n);
    }
  }
  return counts;
}

describe("push service addresses stay in lib/push", () => {
  const found: { file: string; text: string; count: number }[] = [];
  const gone: { file: string; text: string; count: number }[] = [];
  const bots: { file: string; text: string; count: number }[] = [];
  for (const path of sourceFiles(webRoot)) {
    const file = relative(webRoot, path);
    const source = readFileSync(path, "utf8");
    for (const [text, count] of countWatched(file, source, GONE)) gone.push({ file, text, count });
    if (file !== BOTS_FILE) {
      for (const [text, count] of countWatched(file, source, BOTS)) bots.push({ file, text, count });
    }
    if (file.startsWith("lib/push/")) continue;
    for (const [text, count] of countWatched(file, source)) {
      found.push({ file, text, count });
    }
  }

  test("the scan reads the app (sanity check)", () => {
    expect(sourceFiles(webRoot).length).toBeGreaterThan(500);
    // lib/push itself names them, so the reader does find them.
    const inside = countWatched("config.ts", readFileSync(join(import.meta.dir, "config.ts"), "utf8"));
    expect(inside.get("PUSH_GATEWAY_") ?? 0).toBeGreaterThan(0);
    expect(inside.get("PUSH_TOPIC") ?? 0).toBeGreaterThan(0);
    const botsFile = countWatched(BOTS_FILE, readFileSync(join(webRoot, BOTS_FILE), "utf8"), BOTS);
    expect(Object.fromEntries(botsFile)).toEqual({ TELEGRAM_BOTS_URL: 1, "telegram-bots:8080": 1 });
  });

  test("comments are not code", () => {
    const counts = countWatched("x.ts", "// PUSH_GATEWAY_URL\n/* GORUSH_URL /api/push/send */\nconst a = 1;\n", [...WATCHED, ...GONE]);
    expect([...counts.keys()]).toEqual([]);
    const named = countWatched("x.ts", "const u = process.env.NOTIFICATIONS_SERVER_URL + `/api/push/x`;", GONE);
    expect(Object.fromEntries(named)).toEqual({ NOTIFICATIONS_SERVER_URL: 1, "/api/push/": 1 });
  });

  test("the old push path is named nowhere, lib/push included, except GONE_ALLOWED", () => {
    const unexpected = gone.filter(
      (g) => !GONE_ALLOWED.some((a) => a.file === g.file && a.text === g.text && a.count === g.count),
    );
    expect(unexpected).toEqual([]);
  });

  test("every GONE_ALLOWED entry still matches (remove the ones that do not)", () => {
    const stale = GONE_ALLOWED.filter(
      (a) => !gone.some((g) => g.file === a.file && g.text === a.text && g.count === a.count),
    );
    expect(stale).toEqual([]);
  });

  test("only lib/telegramBots.ts names the telegram-bots container's address", () => {
    expect(bots).toEqual([]);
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
