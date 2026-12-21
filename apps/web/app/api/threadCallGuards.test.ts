// apps/web/app/api/threadCallGuards.test.ts
//
// Every route under telegram-thread/, video-call/ and internal-messages/ acts
// on one conversation or call. Each must either call a guard that applies the
// conversation's, call's or chart's rule, or be listed below with the reason
// it answers without one (the bot's service key, a patient's invite or capture
// token, a webhook signature, or a route that only works on the caller's own
// threads). A new route that does neither fails here.

import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Glob } from "bun";

const API = import.meta.dir;
const FOLDERS = ["telegram-thread", "video-call", "internal-messages"];

/** Calls that apply a rule to the conversation, call or chart the route acts on. */
const GUARD = new RegExp(
  "\\b(" +
    [
      "denyUnlessThreadAccess", // a patient's Telegram conversation (lib/telegram-thread-access.ts)
      "denyUnlessCallAccess", // one call: its chart's rule (lib/video-call-access.ts)
      "denyUnlessChartAccess", // a patient's chart (lib/patient/chartAccessDb.ts)
      "denyUnlessInternalMember", // staff conversation: members now
      "getInternalThreadById", // staff conversation: members now (null otherwise)
      "getInternalThreadBySlug",
      "markInternalThreadAsRead", // throws for someone not in the thread
      "leaveThread", // only the caller's own active membership
      "addParticipantsToThread", // only someone in the thread adds people
    ].join("|") +
    ")\\(",
);

/** Routes that answer without one of the guards above, and why. */
const REVIEWED: Record<string, string> = {
  // The bot service (FIRSTLINE_SERVICE_KEY), see telegram-thread/callerChecks.test.ts.
  "telegram-thread/[telegramChatId]/save-message/route.ts": "bot service key",
  "telegram-thread/[telegramChatId]/get-intake-url/route.ts": "bot service key",
  "telegram-thread/link-patient/route.ts": "bot service key",
  "telegram-thread/new-thread/route.ts": "bot service key",
  "telegram-thread/save-follow-up/route.ts": "bot service key",
  "telegram-thread/CRON/v1-chat-follow-up/route.ts": "bot service key",
  "telegram-thread/get-follow-ups/route.ts": "triage's follow-up list (and the bot), no one conversation",
  // The patient's side of a call: a signed invite or capture token, or LiveKit's signature.
  "video-call/join/route.ts": "patient invite token",
  "video-call/media/route.ts": "patient invite token",
  "video-call/media/delete/route.ts": "patient invite token",
  "video-call/photo-consent/route.ts": "patient invite token",
  "video-call/transcription-consent/route.ts": "patient invite token",
  "video-call/capture/route.ts": "90-second capture token",
  "video-call/webhook/route.ts": "LiveKit webhook signature",
  // The caller's own staff conversations.
  "internal-messages/route.ts": "lists the caller's own threads",
  "internal-messages/direct/route.ts": "opens the caller's own direct thread",
  "internal-messages/group/route.ts": "creates a group with the caller in it",
  "internal-messages/contact-admin/route.ts": "opens the caller's own thread with the admins",
};

const files = FOLDERS.flatMap((folder) =>
  [...new Glob("**/route.ts").scanSync({ cwd: join(API, folder) })].map((f) => `${folder}/${f}`),
).sort();

describe("thread, call and staff-conversation routes check what they act on", () => {
  test("finds the routes", () => {
    expect(files.length).toBeGreaterThan(30);
  });

  test("each calls a guard or is reviewed", () => {
    const unguarded = files.filter(
      (f) => !GUARD.test(readFileSync(join(API, f), "utf8")) && !(f in REVIEWED),
    );
    expect(unguarded).toEqual([]);
  });

  test("a reviewed route that now calls a guard, or is gone, leaves the list", () => {
    const stale = Object.keys(REVIEWED).filter(
      (f) => !files.includes(f) || GUARD.test(readFileSync(join(API, f), "utf8")),
    );
    expect(stale).toEqual([]);
  });
});
