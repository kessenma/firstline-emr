// apps/web/app/api/telegram-thread/callerChecks.test.ts
// proxy.ts passes every /api/telegram-thread/* request on to its handler, so
// each handler checks who is calling: a signed-in staff member, or the bot
// service presenting FIRSTLINE_SERVICE_KEY. For every route file here:
//
// - one that names neither check fails;
// - one that the bot service alone calls answers the service key and reads no
//   session (a signed-in person is not the bot);
// - one that answers both must be listed below with the reason.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const dir = import.meta.dir;

// A session read is a call; an import alone reads nothing.
const STAFF_SESSION = /\b(verifySessionFromRequest|getServerSession)\(/;
const SERVICE_KEY = /\bvalidateApiKey\(|FIRSTLINE_SERVICE_KEY/;

// Called by the bot service alone (apps/notifications-server): what each
// one stores or hands out is the bot's to say, not a signed-in person's.
const botOnly: Record<string, string> = {
  "[telegramChatId]/save-message/route.ts": "saves what a patient wrote to the bot",
  "link-patient/route.ts": "redeems the link code a patient sent to the bot",
  "new-thread/route.ts": "opens the thread for a new chat",
  "[telegramChatId]/get-intake-url/route.ts": "hands the bot a patient's intake link",
  "save-follow-up/route.ts": "records a follow-up the bot sent",
  "CRON/v1-chat-follow-up/route.ts": "lists the chats the bot follows up",
};

// Answer a session and the service key on purpose.
const both: Record<string, string> = {
  "get-follow-ups/route.ts": "the Triage follow-up list; the service key reads it too",
};

/** Why a route file does not pass, or null. */
export function callerCheckProblem(file: string, source: string): string | null {
  const session = STAFF_SESSION.test(source);
  const key = SERVICE_KEY.test(source);
  if (!session && !key) return "names no caller check";
  if (file in botOnly) {
    if (!key) return "meant for the bot service, but does not check the service key";
    if (session) return "meant for the bot service, but reads a session";
    return null;
  }
  if (session && key && !(file in both)) {
    return "answers a session and the service key: drop one, or list it under `both` with the reason";
  }
  if (key && !session && !(file in both)) {
    return "checks the service key only: list it under `botOnly` with what the bot does there";
  }
  return null;
}

test("every telegram-thread route checks its caller", () => {
  const files = [...new Glob("**/route.ts").scanSync({ cwd: dir })].sort();
  expect(files.length).toBeGreaterThan(10);
  const problems: string[] = [];
  for (const file of files) {
    const problem = callerCheckProblem(file, readFileSync(join(dir, file), "utf8"));
    if (problem) problems.push(`${file}: ${problem}`);
  }
  expect(problems).toEqual([]);
});

test("the rule tells the cases apart", () => {
  const session = "const session = await verifySessionFromRequest(request);";
  const key = "if (token !== process.env.FIRSTLINE_SERVICE_KEY) return refused;";
  const helper = "if (!validateApiKey(authHeader)) return refused;";
  const unusedImport = 'import { verifySessionFromRequest } from "@/lib/dal";';
  const botRoute = "link-patient/route.ts";
  const staffRoute = "[telegramChatId]/send-text/route.ts";

  expect(callerCheckProblem(staffRoute, "return data;")).not.toBeNull();
  expect(callerCheckProblem(staffRoute, session)).toBeNull();
  // A staff route that starts answering the service key as well has to say why.
  expect(callerCheckProblem(staffRoute, `${session} ${key}`)).not.toBeNull();
  expect(callerCheckProblem("get-follow-ups/route.ts", `${session} ${helper}`)).toBeNull();

  expect(callerCheckProblem(botRoute, key)).toBeNull();
  expect(callerCheckProblem(botRoute, helper)).toBeNull();
  expect(callerCheckProblem(botRoute, `${unusedImport} ${key}`)).toBeNull();
  // The bot's routes: no session, with or without the key.
  expect(callerCheckProblem(botRoute, `${session} ${key}`)).not.toBeNull();
  expect(callerCheckProblem(botRoute, session)).not.toBeNull();
  // A new key-only route has to be named as the bot's.
  expect(callerCheckProblem("some-new/route.ts", helper)).not.toBeNull();
});

test("the listed routes still exist", () => {
  for (const file of [...Object.keys(botOnly), ...Object.keys(both)]) {
    expect(() => readFileSync(join(dir, file), "utf8")).not.toThrow();
  }
});
