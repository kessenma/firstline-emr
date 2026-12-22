// apps/web/lib/demo/ownRights.ts
//
// A demo visitor gives or takes the admin rights of their own demo account
// (POST /api/demo/me; docs/features/specialties-and-demo-entry, "The demo entry"). On a demo a
// visitor chooses at the entry whether they come in with admin rights, and may change their
// mind later in Profile; this is the request behind that switch.
//
// Whose rights: the signed-in account's, taken from the session and from nowhere else. The
// request carries `adminRights` (true or false) and no other field, so there is nothing in it
// that could name another account. A seeded account keeps its rights whoever is signed in as
// it: the answer is the demo's 403.
//
// Rights are read from the database on every request (lib/dal.ts), so the change holds from
// the next request on, in the same session.

import { demoBlockedBody } from "@firstline/shared/demo";
import { isDemo } from "./config";
import { DEMO_BODY_REFUSED, readDemoBody } from "./entryChoice";

export interface OwnRightsOutcome {
  status: number;
  body: Record<string, unknown>;
}

/**
 * Work out the answer. `userId` is the signed-in account (null: nobody is signed in).
 * `setRights` switches the rights of a visitor's own copy and answers false, changing nothing,
 * for any other account.
 */
export async function setOwnAdminRights(params: {
  bodyText: string;
  userId: string | null;
  setRights: (userId: string, on: boolean) => Promise<boolean>;
}): Promise<OwnRightsOutcome> {
  if (!(await isDemo())) return { status: 404, body: { error: "Not found" } };
  if (!params.userId) return { status: 401, body: { error: "Unauthorized" } };
  const read = readDemoBody(params.bodyText, ["adminRights"]);
  if (!read.ok) return { status: 400, body: { error: read.error } };
  const { adminRights } = read.body;
  if (typeof adminRights !== "boolean") return { status: 400, body: { error: DEMO_BODY_REFUSED } };
  const own = await params.setRights(params.userId, adminRights);
  if (!own) return { status: 403, body: { ...demoBlockedBody() } };
  return { status: 200, body: { ok: true, adminRights } };
}
