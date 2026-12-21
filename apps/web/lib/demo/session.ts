// apps/web/lib/demo/session.ts
//
// Entering the demo: who a visitor becomes, and what happens on the way in
// (docs/features/demo-mode-contract.md, sections 1 and 2). Used by
// POST /api/demo/session (phones) and by the NextAuth "demo" provider (web),
// so both do the same things in the same order:
//
//   rate limit per address → reset if the demo has been quiet → load the
//   seeded account by its fixed id → note the entry.

import { eq } from "drizzle-orm";
import type { DemoRole } from "@firstline/shared/demo";
import { db } from "@/db/connection";
import { users } from "@/db/schema";
import { checkRateLimit } from "@/lib/auth-db-helpers";
import { isDemo } from "./config";
import { DEMO_ROLES } from "./info";
import { recordDemoEntry, resetDemoIfDue } from "./reset";
import { DEMO_ADMIN_KEY, DEMO_DOCTOR_KEY, seedId } from "./seed";

/**
 * The seeded account behind each role offered (DEMO_ROLES in ./info). A role is a word from
 * that list; which account it means is decided here and nowhere in a request.
 */
const ROLE_ACCOUNT: Partial<Record<DemoRole, string>> = {
  admin: DEMO_ADMIN_KEY,
  doctor: DEMO_DOCTOR_KEY,
};

export const DEMO_ENTRY_LIMIT = { max: 20, windowMs: 60_000 } as const;
export const DEMO_ENTRY_LIMIT_MESSAGE = "Too many tries. Wait a minute.";

/** The role asked for: missing means the default, anything not offered is null. */
export function parseDemoRole(value: unknown): DemoRole | null {
  if (value === undefined || value === null || value === "") return DEMO_ROLES[0];
  return typeof value === "string" && (DEMO_ROLES as readonly string[]).includes(value)
    ? (value as DemoRole)
    : null;
}

/** The fixed id of the seeded account for a role. */
export function demoAccountId(role: DemoRole): string | null {
  const key = ROLE_ACCOUNT[role];
  return key ? seedId("users", key) : null;
}

/** The caller's address, as the reverse proxy reports it. */
export function demoClientAddress(headers: {
  get(name: string): string | null;
}): string {
  const forwarded = headers.get("x-forwarded-for");
  return (forwarded?.split(",")[0] ?? headers.get("x-real-ip") ?? "unknown").trim() || "unknown";
}

export type DemoEntry =
  | { ok: true; user: NonNullable<Awaited<ReturnType<typeof loadDemoAccount>>> }
  | { ok: false; status: 404 | 429 | 503; error: string };

function loadDemoAccount(id: string) {
  return db.query.users.findFirst({
    where: eq(users.id, id),
    with: { admin: true, settings: true },
  });
}

/**
 * Why the account found for a role can't be entered as, or null when it can. Every role needs
 * an approved account. The doctor entry is refused while its account has admin rights: it is
 * seeded without them and no route a demo allows gives them, so this only holds the line if
 * the seed or the policy changes later. Entering as a doctor never signs anyone in as an admin.
 */
export function demoAccountProblem(
  role: DemoRole,
  account: { authorized: boolean | null; admin?: unknown } | null | undefined,
): string | null {
  if (!account) return "is missing";
  if (!account.authorized) return "is not approved";
  if (role !== "admin" && account.admin) return "has admin rights";
  return null;
}

/**
 * Let a visitor in as `role`. Answers 404 on a server that isn't a demo,
 * before anything else is looked at.
 */
export async function enterDemo(
  role: DemoRole,
  address: string,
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

  const id = demoAccountId(role);
  const user = id ? await loadDemoAccount(id) : undefined;
  const problem = demoAccountProblem(role, user);
  if (!user || problem) {
    console.error(`[demo] the seeded account for role "${role}" ${problem}`);
    return { ok: false, status: 503, error: "The demo is not ready. Try again in a minute." };
  }

  await recordDemoEntry(now);
  return { ok: true, user };
}

/**
 * For the NextAuth "demo" provider: the seeded account to sign in as, or null
 * on a server that isn't a demo (nothing is looked up there). Throws with a
 * message the sign-in page can show when the visitor has to wait or asked for
 * a role that isn't offered.
 */
export async function authorizeDemoVisitor(
  role: unknown,
  headers: { get(name: string): string | null },
  now: Date = new Date(),
) {
  if (!(await isDemo())) return null;
  const wanted = parseDemoRole(role);
  if (!wanted) throw new Error("That role is not offered in the demo");
  const entry = await enterDemo(wanted, demoClientAddress(headers), now);
  if (!entry.ok) {
    if (entry.status === 404) return null;
    throw new Error(entry.error);
  }
  return entry.user;
}
