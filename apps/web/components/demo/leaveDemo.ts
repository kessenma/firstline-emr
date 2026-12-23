// apps/web/components/demo/leaveDemo.ts
//
// "Leave the demo" on the web, where sign-out is on a demo server: the server lets this
// browser's own demo copy go and clears its visitor cookie (POST /api/demo/leave, the same
// route the phone uses), then the person is signed out and lands on the demo's entry page,
// which hands out a new visitor id for the next entry. A banner this browser closed is back
// for that next visitor.

import { forgetClosed } from "./bannerClose";

export const LEAVE_DEMO_TEXT = {
  action: "Leave the demo",
  title: "Leave the demo?",
  message: "You'll be signed out and your demo account is cleared.",
  cancel: "Stay",
} as const;

/** Where the person lands afterwards: the demo's entry (sign-in page with the demo card). */
export const DEMO_ENTRY_PATH = "/auth/login";

export type LeaveDemoResult = { ok: true } | { ok: false; error: string };

export async function leaveWebDemo(deps: {
  signOut: (options: { callbackUrl: string }) => Promise<unknown>;
  fetchImpl?: typeof fetch;
}): Promise<LeaveDemoResult> {
  const doFetch = deps.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch("/api/demo/leave", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: "{}",
    });
  } catch {
    return { ok: false, error: "No connection to the server. Try again." };
  }
  // Without a visitor id (400) there is no copy to let go: signing out is all that's left.
  if (!res.ok && res.status !== 400) {
    return { ok: false, error: "Could not leave the demo. Try again." };
  }
  forgetClosed(typeof window === "undefined" ? null : window.localStorage);
  await deps.signOut({ callbackUrl: DEMO_ENTRY_PATH });
  return { ok: true };
}
