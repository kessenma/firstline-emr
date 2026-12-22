// apps/web/components/demo/demoCalls.ts
//
// The three demo routes the web's entry and the Profile box call, beside the sign-in itself
// (docs/features/demo-mode-contract.md, section 2). Each sends an empty body or one closed
// field: the browser's httpOnly cookie is the visitor's id, and the session is the account.

import type { DemoVisitorAnswer } from "@firstline/shared/demo";
import { readVisitorAnswer } from "./demoEntry";

type Fetch = typeof fetch;

const post = (doFetch: Fetch, path: string, body: string) =>
  doFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    body,
  });

/**
 * Does the server know this browser (POST /api/demo/visitor)? `known: false` also when the
 * question could not be asked: the entry then asks its questions, which always works.
 */
export async function askVisitor(doFetch: Fetch = fetch): Promise<DemoVisitorAnswer> {
  try {
    const res = await post(doFetch, "/api/demo/visitor", "{}");
    if (!res.ok) return { known: false };
    return readVisitorAnswer(await res.json()) ?? { known: false };
  } catch {
    return { known: false };
  }
}

export type StartFreshResult = { ok: true } | { ok: false; error: string };

/** Where a browser gets its visitor id: the demo's sign-in page sets the cookie (proxy.ts). */
export const DEMO_ENTRY_PAGE = "/auth/login";

/**
 * "Start fresh": the server lets every account of this browser's id go and clears the cookie
 * (POST /api/demo/leave), then the sign-in page is asked once more so the browser holds a new
 * id before the next entry. Without that second step the new account would belong to an id
 * nobody keeps, and the next visit would not find it.
 */
export async function startFresh(doFetch: Fetch = fetch): Promise<StartFreshResult> {
  let res: Response;
  try {
    res = await post(doFetch, "/api/demo/leave", "{}");
  } catch {
    return { ok: false, error: "No connection to the server. Try again." };
  }
  // 400: the browser holds no id, so there is nothing to let go.
  if (!res.ok && res.status !== 400) {
    return { ok: false, error: "Could not start fresh. Try again." };
  }
  try {
    await doFetch(DEMO_ENTRY_PAGE, { method: "GET", credentials: "same-origin", cache: "no-store" });
  } catch {
    // The entry still works without the cookie; only "Welcome back" would miss next time.
  }
  return { ok: true };
}

export type OwnRightsResult = { ok: true; adminRights: boolean } | { ok: false; error: string };

/** Give or take the admin rights of the signed-in visitor's own account (POST /api/demo/me). */
export async function setOwnAdminRights(adminRights: boolean, doFetch: Fetch = fetch): Promise<OwnRightsResult> {
  let res: Response;
  try {
    res = await post(doFetch, "/api/demo/me", JSON.stringify({ adminRights }));
  } catch {
    return { ok: false, error: "No connection to the server. Try again." };
  }
  let body: { ok?: unknown; adminRights?: unknown; error?: unknown } | null = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (res.ok && body?.ok === true && typeof body.adminRights === "boolean") {
    return { ok: true, adminRights: body.adminRights };
  }
  return {
    ok: false,
    error: typeof body?.error === "string" && body.error ? body.error : "Could not change the admin rights. Try again.",
  };
}
