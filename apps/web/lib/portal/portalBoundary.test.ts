// apps/web/lib/portal/portalBoundary.test.ts
//
// Keeps the patient portal a closed loop (docs/features/patient-portal/README.md, D5 and D8).
// Staff sends of patient content reach a patient only through deliverToPatient()
// (lib/patient-channel/deliver.ts), the one place that will choose Telegram or the portal.
// Source scan, like lib/telegramBoundary.test.ts:
//   1. sendTelegramText and callTelegramBotApi are named only in lib/telegram-send.ts and the
//      seam, plus the allow-list below (file, count, reason): the notice sender of Phase 6,
//      which sends only fixed texts. Other senders of fixed bot texts that aren't patient
//      content use the Telegram package and are listed in lib/telegramBoundary.test.ts (F27).
//   2. Nothing under app/api/portal/ or lib/portal/ (except lib/portal/bot/) imports the
//      Telegram sender.
//   3. The allow-list isn't stale: each listed file still names them that many times.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const webRoot = join(import.meta.dir, "..", "..");

const SENDER = "lib/telegram-send.ts";
const SEAM = "lib/patient-channel/deliver.ts";
const SENDER_NAMES = /\b(?:sendTelegramText|callTelegramBotApi)\b/g;

/** Files that may call the Telegram sender directly, besides the sender and the seam. */
const MAY_SEND_DIRECTLY: Record<string, { count: number; reason: string }> = {
  "lib/portal/bot/doorbell.ts": {
    count: 2,
    reason:
      "sends the fixed notice texts (doorbell, invite, mode change) that lib/portal/notices/texts.ts makes; never message content",
  },
};

/** Portal code that may import the Telegram sender: the bot-facing part only. */
const PORTAL_DIRS = ["app/api/portal/", "lib/portal/"];
const PORTAL_MAY_IMPORT = ["lib/portal/bot/"];
const IMPORTS_SENDER = /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["'][^"']*telegram-send(?:\.ts)?["']/;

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
/** Code without comments, so a sentence about the sender is not a use of it. */
const code = (file: string) => read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const mentions = (file: string) => (code(file).match(SENDER_NAMES) ?? []).length;

test("the walk covers the app", () => {
  expect(files.length).toBeGreaterThan(1000);
  expect(files).toContain(SENDER);
  expect(files).toContain(SEAM);
});

test("only the sender and deliverToPatient() call sendTelegramText and callTelegramBotApi", () => {
  const offenders = files
    .filter((file) => file !== SENDER && file !== SEAM)
    .filter((file) => mentions(file) > 0 && MAY_SEND_DIRECTLY[file]?.count !== mentions(file))
    .map((file) => `${file}: ${mentions(file)}`);
  expect(offenders).toEqual([]);
  // The seam itself sends through both.
  const seam = code(SEAM);
  expect(seam).toContain("sendTelegramText(");
  expect(seam).toContain("callTelegramBotApi(");
});

test("portal code doesn't import the Telegram sender", () => {
  const offenders = files.filter(
    (file) =>
      PORTAL_DIRS.some((dir) => file.startsWith(dir)) &&
      !PORTAL_MAY_IMPORT.some((dir) => file.startsWith(dir)) &&
      IMPORTS_SENDER.test(code(file)),
  );
  expect(offenders).toEqual([]);
});

test("the allow-list is not stale", () => {
  for (const [file, { count, reason }] of Object.entries(MAY_SEND_DIRECTLY)) {
    expect(reason.length).toBeGreaterThan(0);
    expect(`${file}: ${files.includes(file) ? mentions(file) : "missing"}`).toBe(`${file}: ${count}`);
  }
});
