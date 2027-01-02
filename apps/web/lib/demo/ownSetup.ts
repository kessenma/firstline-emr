// apps/web/lib/demo/ownSetup.ts
//
// A demo visitor switches their own demo between surgical missions and telehealth
// (POST /api/demo/setup; org-modules D14, decided ORG24/ORG25). The question is asked at the
// entry; this is the switch in the demo banner that changes the answer later.
//
// Whose demo: the signed-in account's, taken from the session and from nowhere else. The body
// is `{ setup: "surgical" | "telehealth" }` and nothing else. Anyone who is not a visitor (a
// seeded account, the reviewer) gets the demo's 403. What changes is lib/demo/visitorSetup.ts.

import { demoBlockedBody, isDemoSetup, type DemoSetup } from "@firstline/shared/demo";
import { isDemo } from "./config";
import { DEMO_BODY_REFUSED, readDemoBody } from "./entryChoice";
import type { SetupWrite } from "./visitorSetup";

export interface OwnSetupOutcome {
  status: number;
  body: Record<string, unknown>;
}

/** Work out the answer. `userId` is the signed-in account (null: nobody is signed in). */
export async function setOwnSetup(params: {
  bodyText: string;
  userId: string | null;
  write: (userId: string, setup: DemoSetup) => Promise<SetupWrite>;
}): Promise<OwnSetupOutcome> {
  if (!(await isDemo())) return { status: 404, body: { error: "Not found" } };
  if (!params.userId) return { status: 401, body: { error: "Unauthorized" } };
  const read = readDemoBody(params.bodyText, ["setup"]);
  if (!read.ok) return { status: 400, body: { error: read.error } };
  const { setup } = read.body;
  if (!isDemoSetup(setup)) return { status: 400, body: { error: DEMO_BODY_REFUSED } };
  const written = await params.write(params.userId, setup);
  if (!written.ok) return written.status === 404 ? { status: 404, body: { error: "Not found" } } : { status: 403, body: { ...demoBlockedBody() } };
  return { status: 200, body: { ok: true, setup: written.setup } };
}
