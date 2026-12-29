// apps/web/components/adminDashboard/adminSessionWatch.ts
//
// One place that notices an ended session on the admin dashboard. Every admin route answers
// 401 when the session is missing or has ended, and 403 when someone signed in isn't an admin
// (lib/org/http.ts, plan D6). The sections call those routes in many ways (plain fetch,
// React Query, small API helpers), so instead of each section looking for the 401, the
// dashboard watches the answers while it is open and shows one "session ended" dialog
// (AdminSessionEnded.tsx). The watch only reads the status: every caller still gets the
// same response object, untouched.

/** The admin routes whose 401 means "this session has ended". */
const ADMIN_ROUTE_PREFIXES = ["/api/admin/", "/api/powersync/"] as const;

/** Steps before sign-in that live under /api/admin but don't use the session (proxy.ts). */
const NOT_SESSION_ROUTES = ["/api/admin/verify-user-code", "/api/admin/validate-verification-access"] as const;

function pathOf(input: RequestInfo | URL, origin: string): string | null {
  try {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, origin);
    return url.origin === origin ? url.pathname : null;
  } catch {
    return null;
  }
}

/** True when this answer says the dashboard's session has ended. */
export function endsAdminSession(input: RequestInfo | URL, status: number, origin: string): boolean {
  if (status !== 401) return false;
  const path = pathOf(input, origin);
  if (!path) return false;
  if (NOT_SESSION_ROUTES.some((p) => path === p || path.startsWith(`${p}/`))) return false;
  return ADMIN_ROUTE_PREFIXES.some((p) => path.startsWith(p));
}

type FetchHost = { fetch: typeof fetch; location: { origin: string } };

/**
 * Watches `host.fetch` (the window) and calls `onEnded` for each admin answer that says the
 * session has ended. Returns the function that stops watching.
 */
export function watchAdminSession(onEnded: () => void, host: FetchHost = window): () => void {
  const previous = host.fetch;
  let watching = true;
  const watched: typeof fetch = async (input, init) => {
    const response = await previous.call(host, input, init);
    if (watching && endsAdminSession(input, response.status, host.location.origin)) {
      try {
        onEnded();
      } catch {
        // The dialog failing to open must never break the caller's request.
      }
    }
    return response;
  };
  host.fetch = watched;
  return () => {
    watching = false;
    // Put the old fetch back only when nobody wrapped ours since; otherwise ours stays as a
    // plain pass-through.
    if (host.fetch === watched) host.fetch = previous;
  };
}
