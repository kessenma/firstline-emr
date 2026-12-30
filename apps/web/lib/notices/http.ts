// Docs: https://docs.firstline.care/command-line/notices/
// apps/web/lib/notices/http.ts
// The handler of POST /api/cli/notices (`firstline notices send`, notification-taps plan D9). In
// order, each request meets:
//   1. the test-accounts switch: off → the answer an address without a route gets, for every
//      method and caller, before anything else is looked at (lib/testAccounts/noRoute.ts);
//   2. the caller: a command-line token of an admin's key with NOTICES_SCOPE; a session doesn't
//      count. A test account, or an account one made, is refused like it is for test accounts;
//   3. the request: a known kind (or "all"), a kind the command sends at all, and `to`;
//   4. the accounts: test accounts only, whose time has not run out (send.ts);
//   5. the limit: `--kind all` once a minute per account, single kinds 20 a minute (limit.ts);
//   6. the plan (plan.ts), then each notice through the real send path (send.ts).
// Answers are never cached.

import { NextResponse } from "next/server";
import {
  NOTICES_LIMITS,
  NOTICES_SCOPE,
  neverSentReason,
  parseNoticeKind,
  type NoticeKindId,
  type NoticesSendResponse,
} from "@firstline/shared/notifications";
import { NO_STORE, readSmallJson, withCli, type WithCliDeps } from "@/lib/cli/keys/http";
import type { VerifiedCli } from "@/lib/cli/keys/store";
import { cliServerUrl } from "@/lib/cli/serverAddress";
import { TestAccountsRefusal } from "@/lib/testAccounts/create";
import { answerAsNoRoute } from "@/lib/testAccounts/noRoute";
import { testAccountsOn } from "@/lib/testAccounts/switch";
import { noticeLimiter, type NoticeLimiter } from "./limit";
import { planNotices } from "./plan";
import { realSenders, resolveTargets, sendPlanned, type NoticesDb, type ResolveOutcome, type Senders } from "./send";

export interface NoticesDeps {
  on: () => boolean;
  noRoute: (request: Request) => Promise<Response>;
  verify?: WithCliDeps["verify"];
  db: () => Promise<NoticesDb>;
  /** Refuses a caller who is a test account, or was made by one (throws TestAccountsRefusal). */
  refuseCaller: (database: NoticesDb, userId: string) => Promise<void>;
  resolve: (database: NoticesDb, to: string, now: Date) => Promise<ResolveOutcome>;
  senders: Senders;
  limiter: NoticeLimiter;
  now: () => Date;
}

const defaults: NoticesDeps = {
  on: testAccountsOn,
  noRoute: (request) => answerAsNoRoute(request),
  db: async () => (await import("@/db")).db,
  refuseCaller: async (database, userId) => {
    const { refuseTestAccountCaller } = await import("@/lib/testAccounts/create");
    await refuseTestAccountCaller(database, userId, "send notices to");
  },
  resolve: resolveTargets,
  senders: realSenders,
  limiter: noticeLimiter,
  now: () => new Date(),
};

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

/** A method the route has no use for: off, an address without a route; on, 405. */
export async function otherNoticesMethod(request: Request, deps: Partial<NoticesDeps> = {}): Promise<Response> {
  const d = { ...defaults, ...deps };
  if (!d.on()) return d.noRoute(request);
  return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
}

export const KIND_ERROR = (kind: string) => `Unknown kind "${kind}". firstline notices kinds lists them.`;

/** `{ kind, to }`, or the sentence that says what is wrong. */
export function sendRequestFrom(body: unknown): { kind: NoticeKindId | "all"; to: string } | string {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Send a JSON object: { kind, to }.";
  const b = body as Record<string, unknown>;
  const unknown = Object.keys(b).filter((k) => k !== "kind" && k !== "to");
  if (unknown.length) return `Unknown field: ${unknown.join(", ")}.`;
  if (typeof b.kind !== "string" || !b.kind) return "Say which kind: a kind's id, or all.";
  const kind = parseNoticeKind(b.kind);
  if (!kind) return KIND_ERROR(b.kind.slice(0, 80));
  if (typeof b.to !== "string" || !b.to.trim() || b.to.length > 200) return "Say who gets it: to, a test account's e-mail or a set's label.";
  return { kind, to: b.to };
}

export function sendNoticesRoute(request: Request, deps: Partial<NoticesDeps> = {}): Promise<Response> {
  const d = { ...defaults, ...deps };
  if (!d.on()) return d.noRoute(request);
  return withCli(
    request,
    NOTICES_SCOPE,
    async (caller: VerifiedCli) => {
      const asked = sendRequestFrom(await readSmallJson(request));
      if (typeof asked === "string") return json({ error: asked }, 400);
      if (asked.kind !== "all") {
        const never = neverSentReason(asked.kind);
        if (never) return json({ error: `${asked.kind} is not sent by this command: it ${never}` }, 400);
      }
      const database = await d.db();
      try {
        await d.refuseCaller(database, caller.userId);
      } catch (err) {
        if (err instanceof TestAccountsRefusal) return json({ error: err.message }, err.status);
        throw err;
      }
      const now = d.now();
      const resolved = await d.resolve(database, asked.to, now);
      if (!resolved.ok) return json({ error: resolved.error }, resolved.status);

      const batch = asked.kind === "all" ? "all" : "single";
      const userIds = resolved.targets.map((t) => t.userId);
      const wait = d.limiter.wait(batch, userIds, now);
      if (wait !== null) {
        const what =
          batch === "all"
            ? `--kind all goes to an account once a minute`
            : `single kinds go to an account ${NOTICES_LIMITS.singlePerWindow} times a minute at most`;
        return json({ error: `Too soon: ${what}. Try again in ${wait} s.` }, 429, { "Retry-After": String(wait) });
      }

      const plan = planNotices(asked.kind, resolved.targets);
      if (!plan.send.length) {
        // Nothing fits: say why, with the first reason (single kinds have one per account).
        const reasons = [...new Set(plan.skipped.map((s) => s.reason))];
        return json({ error: `Nothing was sent: ${asked.kind} ${reasons.join("; ")}.`, skipped: plan.skipped }, 409);
      }
      d.limiter.take(batch, userIds, now);
      const sent = [];
      for (const p of plan.send) sent.push(await sendPlanned(p, caller.userId, d.senders));
      const body: NoticesSendResponse = {
        server: cliServerUrl(),
        to: resolved.to,
        accounts: resolved.targets.map((t) => ({ email: t.email, kind: t.kind, admin: t.admin })),
        sent,
        skipped: plan.skipped,
      };
      return json(body);
    },
    d.verify ? { verify: d.verify } : {},
  );
}
