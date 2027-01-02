// apps/web/lib/testAccounts/dashboard.ts
//
// The admin dashboard's Testing section sends one thing: "remove this set" (a plain form, so
// the section needs no script of its own). In order, the request meets:
//   1. the switch: off → the answer an address without a route gets (noRoute.ts), for every
//      method and every caller, before anything about the caller is looked at.
//   2. the caller: a signed-in admin, from the database (lib/dal.ts).
//   3. where the form came from: this server's own pages only. A browser names the page's
//      origin on every form it sends; a form on another site is refused.
//   4. the same rule as the command line (remove.ts): one's own set goes; someone else's needs
//      the word for it and its label typed again, and is logged with whose it was.
// The answer sends the browser back to the dashboard with what happened, as a short code the
// section turns into a sentence. Nothing typed is echoed but a label that passed its check.
//
// Below that, the same overview the section shows, as JSON for the phone's admin (read only;
// app/api/admin/test-accounts/overview).

import {
  isTestAccountLabel,
  type TestAccountSetView,
  type TestAccountsOverviewResponse,
  type TestAccountsStatusResponse,
} from "@firstline/shared/test-accounts";
import { NO_STORE } from "@/lib/cli/keys/http";
import { refuseTestAccountCaller, TestAccountsRefusal, type TestAccountsDb } from "./create";
import { answerAsNoRoute } from "./noRoute";
import { testAccountsOverview } from "./overview";
import { removeTestAccounts } from "./remove";
import { originOf, testAccountsOn } from "./switch";

/** What the section says after a form was sent (TestingSection reads the code from the address). */
export const TESTING_RESULTS = {
  removed: "removed",
  confirm: "confirm",
  "not-yours": "not-yours",
  gone: "gone",
  refused: "refused",
} as const;
export type TestingResult = keyof typeof TESTING_RESULTS;

/** The dashboard address that opens the Testing section, with a result to show. */
export function testingAddress(result?: TestingResult, label?: string): string {
  const query = new URLSearchParams({ testing: result ?? "open" });
  if (label) query.set("set", label);
  return `/admin?${query.toString()}`;
}

export interface DashboardDeps {
  on: () => boolean;
  noRoute: (request: Request) => Promise<Response>;
  db: () => Promise<TestAccountsDb>;
  /** The signed-in account, read from the database. */
  session: (request: Request) => Promise<{ userId: string; isAdmin: boolean } | null>;
  /** This server's own origin, as it knows it. */
  origin: () => string | null;
  deleteFile: (key: string) => Promise<boolean>;
  now: () => Date;
}

const defaults: DashboardDeps = {
  on: testAccountsOn,
  noRoute: (request) => answerAsNoRoute(request),
  db: async () => (await import("@/db")).db,
  session: async (request) => {
    const session = await (await import("@/lib/dal")).verifySessionFromRequest(request, { noRedirect: true });
    return session ? { userId: session.userId, isAdmin: session.isAdmin === true } : null;
  },
  origin: () => originOf(process.env.NEXTAUTH_URL),
  deleteFile: async (key) => {
    const { storageService } = await import("@/lib/storage");
    return storageService.deleteObject(key);
  },
  now: () => new Date(),
};

const refuse = (error: string, status: number): Response => Response.json({ error }, { status, headers: NO_STORE });
const back = (result: TestingResult, label?: string): Response =>
  new Response(null, { status: 303, headers: { ...NO_STORE, Location: testingAddress(result, label) } });

export async function dashboardRemoveRoute(request: Request, deps: Partial<DashboardDeps> = {}): Promise<Response> {
  const d = { ...defaults, ...deps };
  if (!d.on()) return d.noRoute(request);
  const session = await d.session(request);
  // The admin rule of every admin route (lib/org/http.ts): no session 401, not an admin 403.
  if (!session) return refuse("Sign in again.", 401);
  if (!session.isAdmin) return refuse("Unauthorized", 403);
  const from = originOf(request.headers.get("origin"));
  if (!from || from !== d.origin()) return refuse("Send this from the admin dashboard of this server.", 403);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return refuse("Send the dashboard's form.", 400);
  }
  const label = form.get("label");
  if (!isTestAccountLabel(label)) return back("refused");
  const others = form.get("others") === "yes";
  const typed = form.get("confirm");
  if (others && (typeof typed !== "string" || typed.trim() !== label)) return back("confirm", label);

  try {
    const { fileKeys } = await removeTestAccounts(await d.db(), { userId: session.userId, keyId: null }, { label, ...(others ? { others: true } : {}) }, { now: d.now() });
    // Stored files go after the rows, one by one; a file that can't be deleted is left for
    // the storage clean-up and does not undo the removal.
    for (const key of fileKeys) await d.deleteFile(key).catch(() => false);
    return back("removed", label);
  } catch (err) {
    if (!(err instanceof TestAccountsRefusal)) throw err;
    if (err.status === 404) return back("gone", label);
    if (err.status === 403 && !others && err.message.includes("not by you")) return back("not-yours", label);
    return back("refused", label);
  }
}

/** Any other method on the form's address. Off: like every address without a route. */
export async function dashboardOtherMethod(request: Request, deps: Partial<DashboardDeps> = {}, allow = "POST"): Promise<Response> {
  const d = { ...defaults, ...deps };
  if (!d.on()) return d.noRoute(request);
  return Response.json({ error: "Method not allowed" }, { status: 405, headers: { ...NO_STORE, Allow: allow } });
}

// ── What the section shows, as JSON (the phone's admin) ──
//
// The phone can't receive the server-rendered section, so it reads the same overview here. In
// order, as above: the switch (off → as an address without a route), then the one admin rule
// (lib/org/http.ts requireAdmin: 401 signed out, 403 not an admin), which the route hands in.
// No origin check: this only reads, and the answer is never cached. A test account asking gets
// the counts and warnings but no sets, as the section shows it. No password is in it: none is kept.

export interface OverviewDeps extends DashboardDeps {
  /** The admin rule's answer: the admin, or the refusal to send back. */
  admin: () => Promise<{ userId: string } | Response>;
  /** True when the admin asking is a test account, or was made by one (create.ts). */
  viewerIsTestAccount: (userId: string) => Promise<boolean>;
  overview: (userId: string, now: Date) => Promise<{ sets: TestAccountSetView[]; status: TestAccountsStatusResponse }>;
}

const overviewDefaults: Omit<OverviewDeps, "admin"> = {
  ...defaults,
  viewerIsTestAccount: async (userId) => {
    const { db } = await import("@/db");
    try {
      await refuseTestAccountCaller(db, userId, "look at");
      return false;
    } catch (err) {
      if (err instanceof TestAccountsRefusal) return true;
      throw err;
    }
  },
  overview: async (userId, now) => {
    const { db } = await import("@/db");
    return testAccountsOverview(db, now, userId);
  },
};

export async function dashboardOverviewRoute(
  request: Request,
  deps: Partial<OverviewDeps> & Pick<OverviewDeps, "admin">,
): Promise<Response> {
  const d = { ...overviewDefaults, ...deps };
  if (!d.on()) return d.noRoute(request);
  const admin = await d.admin();
  if (admin instanceof Response) return admin;
  const viewerIsTestAccount = await d.viewerIsTestAccount(admin.userId);
  const { sets, status } = await d.overview(admin.userId, d.now());
  const body: TestAccountsOverviewResponse = { sets: viewerIsTestAccount ? [] : sets, status, viewerIsTestAccount };
  return Response.json(body, { headers: NO_STORE });
}
