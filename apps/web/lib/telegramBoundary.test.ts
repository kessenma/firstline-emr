// apps/web/lib/telegramBoundary.test.ts
//
// Keeps lib/telegram-send.ts the only place the web app calls the Telegram
// Bot API (docs/features/demo-mode-plan.md, D5 and F9). A route that calls it
// directly skips the demo guard: on a demo server it would message a real
// chat.
//
// Two ways to reach Telegram are watched:
//   1. the API's address written out anywhere but the sender;
//   2. the node-telegram-bot-api package, which carries the address inside it.
//      The four files that use it today are listed, each with its own demo
//      guard; a fifth fails this test. New code calls callTelegramBotApi().
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const webRoot = join(import.meta.dir, "..");

const API_HOST = ["api", "telegram", "org"].join(".");
const BOT_PACKAGE = ["node", "telegram", "bot", "api"].join("-");

const MAY_NAME_THE_HOST = new Set([
  "lib/telegram-send.ts", // the sender
  // The deploy gate's own alert to the operator (TELEGRAM_OPS_BOT_TOKEN). It
  // runs in the migrate container before the app starts, messages no patient,
  // and can't import from lib/.
  "scripts/check-migrations.ts",
]);

/** Files that send through the package, and the demo guard each must keep. */
const MAY_USE_THE_PACKAGE: Record<string, RegExp> = {
  "utils/telegram/signupConfirmation.ts": /if \(await isDemo\(\)\) return;/,
  "utils/telegram/sendPatientDeletionMessage.ts": /if \(await isDemo\(\)\) return;/,
  "app/api/telegram-thread/new-thread/route.ts": /if \(await isDemo\(\)\) \{\s*return NextResponse\.json\(demoBlockedBody\(\)/,
  "app/api/telegram-thread/[telegramChatId]/new-patient/route.ts":
    /if \(await isDemo\(\)\) \{\s*return NextResponse\.json\(demoBlockedBody\(\)/,
};

function sourceFiles(): string[] {
  const files: string[] = [];
  const patterns = [
    "app/**/*.{ts,tsx,js,mjs}",
    "lib/**/*.{ts,tsx,js,mjs}",
    "utils/**/*.{ts,tsx,js,mjs}",
    "components/**/*.{ts,tsx,js,mjs}",
    "scripts/**/*.{ts,tsx,js,mjs}",
    "db/**/*.{ts,js,mjs}",
    "hooks/**/*.{ts,tsx}",
    "*.{ts,tsx,js,mjs}",
  ];
  for (const pattern of patterns) {
    for (const file of new Glob(pattern).scanSync({ cwd: webRoot })) {
      if (file.includes("node_modules/") || /\.test\.[a-z]+$/.test(file)) continue;
      files.push(file);
    }
  }
  return files;
}

const files = sourceFiles();
const read = (file: string) => readFileSync(join(webRoot, file), "utf8");

test("the walk covers the app", () => {
  expect(files.length).toBeGreaterThan(1000);
  expect(files).toContain("lib/telegram-send.ts");
  expect(files).toContain("proxy.ts");
});

test("only lib/telegram-send.ts names the Telegram Bot API", () => {
  const offenders = files.filter(
    (file) => !MAY_NAME_THE_HOST.has(file) && read(file).includes(API_HOST),
  );
  expect(offenders).toEqual([]);
  // The allow-list is not stale.
  for (const file of MAY_NAME_THE_HOST) {
    expect(`${file}: ${read(file).includes(API_HOST)}`).toBe(`${file}: true`);
  }
});

test("the Telegram package is used only by the four guarded files", () => {
  const users = files.filter((file) => read(file).includes(BOT_PACKAGE)).sort();
  expect(users).toEqual(Object.keys(MAY_USE_THE_PACKAGE).sort());
  for (const [file, guard] of Object.entries(MAY_USE_THE_PACKAGE)) {
    expect(`${file}: ${guard.test(read(file))}`).toBe(`${file}: true`);
  }
});

test("the sender asks isDemo() before it reaches for the network", () => {
  const source = read("lib/telegram-send.ts");
  const body = source.slice(source.indexOf("export async function callTelegramBotApi"));
  expect(body.indexOf("await isDemo()")).toBeGreaterThan(0);
  expect(body.indexOf("await isDemo()")).toBeLessThan(body.indexOf("fetch("));
  // One fetch in the whole file: everything else goes through that function.
  expect(source.split("fetch(").length - 1).toBe(1);
});
