// apps/web/lib/demo/session.ts
//
// Entering the demo: who a visitor becomes, and what happens on the way in
// (docs/features/demo-mode-contract.md, sections 1 and 2). Used by
// POST /api/demo/session (phones) and by the NextAuth "demo" provider (web),
// so both do the same things in the same order:
//
//   rate limit per address → reset if the demo has been quiet → find the
//   visitor's own account by their random id, or make a copy of the role's
//   seeded account and of the patients (within the limits) → note the entry.
//
// What a visitor may ask for (a role alone, the entry's choices, or their last account again)
// is read in ./entryChoice. The choices are set on the visitor's own copy and nowhere else.
//
// A visitor's own account: lib/demo/visitors.ts, docs/features/demo-per-visitor.md.

import { eq } from "drizzle-orm";
import type { DemoRole } from "@firstline/shared/demo";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { checkRateLimit } from "@/lib/auth-db-helpers";
import { APP_TOO_OLD_BODY, APP_TOO_OLD_STATUS, appIsTooOld } from "@/lib/dataShape";
import { isDemo } from "./config";
import {
  DEMO_CHOICE_FIELDS,
  choiceFieldsFromForm,
  readDemoBody,
  readDemoChoice,
  roleAloneChoice,
  type DemoChoice,
} from "./entryChoice";
import { recordDemoEntry, resetDemoIfDue } from "./reset";
import { writeVisitorSetup } from "./visitorSetup";
import { newVisitorKey, parseVisitorKey, visitorKeyFromCookieHeader } from "./visitorCookie";
import { hashAddress, hashVisitorKey } from "./visitorRules";
import {
  addressKey,
  applyChoiceToCopy,
  ensureVisitorSpace,
  findLastVisitorCopy,
  findVisitorCopy,
  makeVisitorCopy,
  markVisitorSeen,
  templateAccountId,
} from "./visitors";
import { personSpecialtiesExtra } from "@/lib/specialties/read";

export { parseDemoRole } from "./entryChoice";

export const DEMO_ENTRY_LIMIT = { max: 20, windowMs: 60_000 } as const;
export const DEMO_ENTRY_LIMIT_MESSAGE = "Too many tries. Wait a minute.";
export const DEMO_NOTHING_TO_RESUME = "That demo account is gone. Choose again.";

/**
 * The fixed id of the seeded account a role's visitor copies are made from. A visitor never
 * signs in as it: each gets a copy (lib/demo/visitors.ts).
 */
export function demoAccountId(role: DemoRole): string | null {
  return templateAccountId(role);
}

/** The caller's address, as the reverse proxy reports it. */
export function demoClientAddress(headers: {
  get(name: string): string | null;
}): string {
  const forwarded = headers.get("x-forwarded-for");
  return (forwarded?.split(",")[0] ?? headers.get("x-real-ip") ?? "unknown").trim() || "unknown";
}

export type DemoEntry =
  | {
      ok: true;
      user: NonNullable<Awaited<ReturnType<typeof loadDemoAccount>>>;
      /** The visitor's random id: the one sent, or a new one for the client to keep. */
      visitor: string;
    }
  | { ok: false; status: 400 | 404 | 410 | 426 | 429 | 503; error: string; code?: string };

function loadDemoAccount(id: string) {
  return db.query.users.findFirst({
    where: eq(users.id, id),
    with: { admin: true, settings: true },
    extras: personSpecialtiesExtra(),
  });
}

/**
 * Why the account found can't be entered as, or null when it can. Every entry needs an approved
 * account, and an entry without admin rights is refused while its account has them. The rights
 * were set as asked just before this is read, so it only holds the line if that ever fails:
 * entering without admin rights (the doctor role alone, or the choice "without") never signs
 * anyone in as an admin. `wanted` is a role alone or the choice made.
 */
export function demoAccountProblem(
  wanted: DemoRole | { adminRights: boolean },
  account: { authorized: boolean | null; admin?: unknown } | null | undefined,
): string | null {
  if (!account) return "is missing";
  if (!account.authorized) return "is not approved";
  const adminRights = typeof wanted === "string" ? wanted === "admin" : wanted.adminRights;
  if (!adminRights && account.admin) return "has admin rights";
  return null;
}

const NOT_READY = "The demo is not ready. Try again in a minute.";

/**
 * Let a visitor in, into their own copy of a seeded account. `wanted` is a role alone (what it
 * has always meant) or a choice read by ./entryChoice. `visitor` is the random id the browser
 * or phone keeps: with it the same copy is found again; without one (older phones), or when it
 * finds nothing, a new copy is made within the limits. Answers 404 on a server that isn't a
 * demo, before anything else is looked at.
 *
 * The choice (admin rights, and for a kind of account its type and specialty) is set on the
 * visitor's own copy, new or found again. "Resume" enters the copy this id used last as it is
 * and makes nothing: without one it answers 410.
 *
 * The address is used only for the limits: the in-memory entry limit and, for a new copy, a
 * hash with the day's key (never the address itself).
 */
export async function enterDemo(
  wanted: DemoRole | DemoChoice,
  address: string,
  visitor: string | null = null,
  now: Date = new Date(),
): Promise<DemoEntry> {
  if (!(await isDemo())) return { ok: false, status: 404, error: "Not found" };
  if (!checkRateLimit(`demo-entry:${address}`, DEMO_ENTRY_LIMIT.max, DEMO_ENTRY_LIMIT.windowMs)) {
    return { ok: false, status: 429, error: DEMO_ENTRY_LIMIT_MESSAGE };
  }

  // A failed reset must not keep visitors out: the old data is still whole.
  try {
    await resetDemoIfDue(now);
  } catch (error) {
    console.error("[demo] reset on entry failed; entering with the data as it is:", error);
  }

  const choice = typeof wanted === "string" ? roleAloneChoice(wanted) : wanted;
  let key = parseVisitorKey(visitor);

  if (choice.resume) {
    const last = key ? await findLastVisitorCopy(hashVisitorKey(key)) : null;
    // As below: an account made before visitors had their own patients gets its space now.
    if (last) await ensureVisitorSpace(hashVisitorKey(key!), now);
    const user = last ? await loadDemoAccount(last.userId) : null;
    if (!last || !user || !user.authorized) {
      return { ok: false, status: 410, error: DEMO_NOTHING_TO_RESUME };
    }
    await markVisitorSeen(last.visitorId, now);
    await recordDemoEntry(now);
    await keepSetup(user.id, choice.setup);
    return { ok: true, user, visitor: key! };
  }

  const { role } = choice;
  let copy = key ? await findVisitorCopy(hashVisitorKey(key), role) : null;
  if (copy) {
    // An account made before visitors had their own patients gets its space now.
    await ensureVisitorSpace(hashVisitorKey(key!), now);
    await applyChoiceToCopy(copy.userId, choice, now);
    const user = await loadDemoAccount(copy.userId);
    if (user && !demoAccountProblem(choice, user)) {
      await markVisitorSeen(copy.visitorId, now);
      await recordDemoEntry(now);
      await keepSetup(user.id, choice.setup);
      return { ok: true, user, visitor: key! };
    }
    // The copy can't be entered as any more (changed so it no longer fits the role): start
    // again with a new id and a new copy. The old one goes at the next cleanup.
    console.warn(`[demo] a visitor's "${role}" copy no longer fits the role; making a new one`);
    key = null;
  }

  key = key ?? newVisitorKey();
  const made = await makeVisitorCopy({
    role,
    keyHash: hashVisitorKey(key),
    ipHash: hashAddress(await addressKey(db, now), address),
    now,
    choice,
  });
  if (!made.ok) {
    if ("templateMissing" in made) {
      console.error(`[demo] the seeded account for role "${role}" is missing or not approved`);
      return { ok: false, status: 503, error: NOT_READY };
    }
    return { ok: false, status: made.status, error: made.error };
  }
  copy = made;

  const user = await loadDemoAccount(copy.userId);
  const problem = demoAccountProblem(choice, user);
  if (!user || problem) {
    console.error(`[demo] a new "${role}" copy ${problem}`);
    return { ok: false, status: 503, error: NOT_READY };
  }
  await recordDemoEntry(now);
  await keepSetup(user.id, choice.setup);
  return { ok: true, user, visitor: key };
}

/**
 * The visitor's answer to "Surgical missions or telehealth?", when the entry asked it
 * (org-modules D14): kept on their rows for their own space only. Never in the way of the entry.
 */
async function keepSetup(userId: string, setup: DemoChoice["setup"]): Promise<void> {
  if (!setup) return;
  try {
    await writeVisitorSetup(userId, setup);
  } catch (error) {
    console.error("[demo] could not keep the visitor's setup:", error instanceof Error ? error.message : String(error));
  }
}

/**
 * POST /api/demo/session: read the JSON body and enter. The body may carry the choice's fields,
 * `visitor`, the id the phone keeps, and `dataShape`, the app's data shape number, and nothing
 * else; whatever is not one of the three shapes (./entryChoice) answers 400 before any account
 * is looked at. 426 for an app that is too old for this server. 404 off a demo.
 */
export async function enterDemoFromBody(
  bodyText: string,
  headers: { get(name: string): string | null },
  now: Date = new Date(),
): Promise<DemoEntry> {
  if (!(await isDemo())) return { ok: false, status: 404, error: "Not found" };
  const read = readDemoBody(bodyText, [...DEMO_CHOICE_FIELDS, "visitor", "dataShape"]);
  if (!read.ok) return { ok: false, status: 400, error: read.error };
  // An app whose data shape is older than this server's is told so before its choice is read
  // (lib/dataShape.ts). No app is while the server's number is 1.
  if (appIsTooOld(read.body.dataShape)) {
    return { ok: false, status: APP_TOO_OLD_STATUS, ...APP_TOO_OLD_BODY };
  }
  const wanted = readDemoChoice(read.body);
  if (!wanted.ok) return { ok: false, status: 400, error: wanted.error };
  const visitor = read.body.visitor;
  if (wanted.choice.resume && !parseVisitorKey(visitor)) {
    return { ok: false, status: 400, error: "No visitor id" };
  }
  return enterDemo(wanted.choice, demoClientAddress(headers), typeof visitor === "string" ? visitor : null, now);
}

/**
 * For the NextAuth "demo" provider: the visitor's own account to sign in as, or
 * null on a server that isn't a demo (nothing is looked up there). The visitor
 * id comes from the browser's cookie (set by proxy.ts on the sign-in page).
 * `wanted` is the role alone, or the sign-in form's fields (role, adminRights,
 * specialty, resume; ./entryChoice). Throws with a message the sign-in page can
 * show when the visitor has to wait or asked for something that isn't offered.
 */
export async function authorizeDemoVisitor(
  wanted: unknown,
  headers: { get(name: string): string | null },
  now: Date = new Date(),
) {
  if (!(await isDemo())) return null;
  const read = readDemoChoice(
    wanted && typeof wanted === "object" ? choiceFieldsFromForm(wanted) : { role: wanted },
  );
  if (!read.ok) throw new Error(read.error);
  const entry = await enterDemo(
    read.choice,
    demoClientAddress(headers),
    visitorKeyFromCookieHeader(headers.get("cookie")),
    now,
  );
  if (!entry.ok) {
    if (entry.status === 404) return null;
    throw new Error(entry.error);
  }
  return entry.user;
}
