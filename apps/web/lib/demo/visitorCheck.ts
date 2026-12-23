// apps/web/lib/demo/visitorCheck.ts
//
// "Is this visitor known?" (POST /api/demo/visitor): tells a browser or phone whether the
// random id it holds still has a demo account, and what kind, so the entry can offer "pick up
// where I left off" truthfully (docs/features/specialties-and-demo-entry, D15).
//
// It answers for the caller's own id and nothing else:
// - the phone sends its id in the body (`{ visitor }`);
// - the web can't read its id (httpOnly cookie), so a body without one falls back to the
//   fl_demo_visitor cookie the browser sends along, as "Leave the demo" does (./leave).
// The id is 128 random bits made by the server (./visitorCookie) and only its hash is stored,
// so no other value finds an account: not a user id, not an e-mail, not a hash. The answer
// describes the account and never names it: no id, no e-mail, no name.
//
// Limited per address like the entry, in a count of its own. It reads; it never makes, changes
// or marks an account, and a demo that is due for its reset is not reset by asking.

import type { DemoVisitorAnswer } from "@firstline/shared/demo";
import { accountTypeWord } from "@firstline/shared/patient";
import { checkRateLimit } from "@/lib/auth-db-helpers";
import { isDemo } from "./config";
import { DEMO_BODY_REFUSED, readDemoBody } from "./entryChoice";
import { DEMO_KINDS, demoKind } from "./info";
import { parseVisitorKey, visitorKeyFromCookieHeader } from "./visitorCookie";
import { hashVisitorKey } from "./visitorRules";
import { isClinician } from "@firstline/shared/user";

export const DEMO_VISITOR_CHECK_LIMIT = { max: 20, windowMs: 60_000 } as const;
export const DEMO_VISITOR_CHECK_LIMIT_MESSAGE = "Too many tries. Wait a minute.";

/** What is read about the copy an id used last (lib/demo/visitors.ts, lastCopyFacts). */
export interface LastCopyFacts {
  /** The role word the copy was made for. */
  role: string;
  accountType: string | null;
  specialties: readonly string[];
  adminRights: boolean;
  lastSeenAt: Date;
}

/** The answer for the account found, or for none. The account as it is now, not as it was made. */
export function visitorAnswer(facts: LastCopyFacts | null): DemoVisitorAnswer {
  if (!facts) return { known: false };
  const clinician = isClinician(facts.accountType);
  const specialty = clinician ? (facts.specialties[0] ?? null) : null;
  // The field: the one whose list has the specialty, else the field of a kind that has no list.
  const byName = specialty ? DEMO_KINDS.find((kind) => kind.specialties?.includes(specialty)) : undefined;
  const made = demoKind(facts.role);
  const field = clinician ? (byName?.field ?? (made && !made.specialties ? made.field : undefined) ?? null) : null;
  return {
    known: true,
    label: accountTypeWord(facts.accountType),
    field,
    specialty,
    adminRights: facts.adminRights,
    lastUsed: facts.lastSeenAt.toISOString(),
  };
}

export interface VisitorCheckOutcome {
  status: number;
  body: DemoVisitorAnswer | { error: string };
}

/** Work out the answer; `lookUp` reads the copy a hashed id used last. */
export async function checkVisitor(params: {
  bodyText: string;
  cookieHeader: string | null;
  address: string;
  lookUp: (keyHash: string) => Promise<LastCopyFacts | null>;
}): Promise<VisitorCheckOutcome> {
  if (!(await isDemo())) return { status: 404, body: { error: "Not found" } };
  const { max, windowMs } = DEMO_VISITOR_CHECK_LIMIT;
  if (!checkRateLimit(`demo-visitor:${params.address}`, max, windowMs)) {
    return { status: 429, body: { error: DEMO_VISITOR_CHECK_LIMIT_MESSAGE } };
  }
  const read = readDemoBody(params.bodyText, ["visitor"]);
  if (!read.ok) return { status: 400, body: { error: read.error } };
  const sent = read.body.visitor;
  const fromBody = parseVisitorKey(sent);
  if (sent !== undefined && !fromBody) return { status: 400, body: { error: DEMO_BODY_REFUSED } };
  const key = fromBody ?? visitorKeyFromCookieHeader(params.cookieHeader);
  if (!key) return { status: 200, body: { known: false } };
  return { status: 200, body: visitorAnswer(await params.lookUp(hashVisitorKey(key))) };
}
