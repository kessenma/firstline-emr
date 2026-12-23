// apps/web/lib/demo/uploadGate.ts
//
// The demo policy for the file upload routes, which the proxy doesn't run on
// (see the matcher in proxy.ts: while the proxy runs, Next holds the whole
// request body in memory and cuts it at 10 MB). Each of those routes calls
// demoBlockForUpload() first, before it reads its caller or its body, and
// gets the same answer the proxy gives every other request
// (docs/features/demo-mode-contract.md, 3 and 7), with the same browser
// protection headers. uploadGate.test.ts checks both: every upload route
// calls it, and it answers like the proxy.
//
// Without DEMO_MODE this is one comparison and then null: no database call,
// no header, no other change.

import { NextResponse } from "next/server";
import { demoBlockedBody } from "@firstline/shared/demo";
import { withProtectionHeaders } from "@/lib/browserProtection/responseHeaders";
import { demoEnvOn, isDemo } from "./config";
import { demoDecision } from "./policy";
import { noteDemoWrite } from "./activity";
import { countsAsDemoWrite } from "./resetPlan";

function noIndex(response: NextResponse): NextResponse {
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

/**
 * Read the rest of the upload and drop it, keeping nothing in memory. A
 * browser that is still sending when the answer comes and the connection
 * closes reports a network error instead of the answer. Next reads the whole
 * body for the proxy before the proxy answers, so this does the same.
 */
async function discardBody(req: Request): Promise<void> {
  if (!req.body || req.bodyUsed) return;
  try {
    const reader = req.body.getReader();
    while (!(await reader.read()).done) {
      // dropped
    }
  } catch {
    // The client went away: nothing left to answer.
  }
}

/**
 * The answer to send instead of running the route, or null to run it.
 * On a demo, a request the policy blocks gets the contract's 403 and a
 * simulated one gets its success reply; one it lets through that can change
 * data is noted for the next reset, as the proxy does.
 *
 *   const demoBlock = await demoBlockForUpload(request);
 *   if (demoBlock) return demoBlock;
 *
 * `noteWrite` is for tests only.
 */
export async function demoBlockForUpload(
  req: Request,
  noteWrite: () => void = noteDemoWrite,
): Promise<NextResponse | null> {
  if (!demoEnvOn() || !(await isDemo())) return null;

  const { pathname } = new URL(req.url);
  const decision = demoDecision(req.method, pathname);
  if (decision === "block") {
    await discardBody(req);
    return withProtectionHeaders(req, noIndex(NextResponse.json(demoBlockedBody(), { status: 403 })));
  }
  if (decision === "simulate") {
    await discardBody(req);
    return withProtectionHeaders(
      req,
      noIndex(NextResponse.json({ success: true, demo: true, message: "Not stored in the demo" })),
    );
  }
  if (countsAsDemoWrite(req.method, pathname)) noteWrite();
  return null;
}
