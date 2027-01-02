// Docs: https://docs.firstline.care/developers/security-model/
// proxy.ts
import { isPhone } from "@/lib/staff-bot/openInApp";
import { CLI_DOWNLOAD_PATH, isCliBearer } from "@firstline/shared/cli";
import { CLI_NOT_ON_THIS_ROUTE, cliTokenAllowedPath } from "@/lib/cli/words";
import { constantTimeEqual } from "@/lib/constantTimeEqual";
import { demoEnvOn, isDemo } from "@/lib/demo/config";
import { demoDecision } from "@/lib/demo/policy";
import { noteDemoWrite } from "@/lib/demo/activity";
import { countsAsDemoWrite } from "@/lib/demo/resetPlan";
import {
  DEMO_VISITOR_COOKIE,
  DEMO_VISITOR_COOKIE_MAX_AGE_S,
  newVisitorKey,
  parseVisitorKey,
} from "@/lib/demo/visitorCookie";
import { demoBlockedBody } from "@firstline/shared/demo";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import type { NextRequest } from "next/server";
import { isPublicStaticFile } from "@/lib/publicFiles";
import { crossSiteRefusal } from "@/lib/browserProtection/requestOrigin";
import { withProtectionHeaders } from "@/lib/browserProtection/responseHeaders";
import { adminReturnPath } from "@/lib/signInReturn";

/** `/api/fhir` and everything under it, and nothing else that merely starts with the letters. */
function isFhirApiPath(pathname: string): boolean {
  return pathname === "/api/fhir" || pathname.startsWith("/api/fhir/");
}

/**
 * Every request passes here first, and every answer leaves with the browser
 * protection headers (lib/browserProtection/responseHeaders.ts): what a route
 * answers, and what is answered here (redirects, refusals).
 */
export async function proxy(req: NextRequest) {
  return withProtectionHeaders(req, await answer(req));
}

/**
 * A request that changes something and carries a cookie has to come from this
 * server's own pages (lib/browserProtection/requestOrigin.ts).
 *
 * On a demo server (and only there) the request is then checked against the
 * demo policy before anything else: a request the demo doesn't allow is
 * answered here and never reaches its route, and every answer is marked
 * "noindex" (docs/features/demo-mode-contract.md, 3 and 7).
 *
 * Without DEMO_MODE that part is one comparison and then the proxy as it
 * always was: no database call, no demo header, no other change.
 */
async function answer(req: NextRequest): Promise<NextResponse> {
  const refused = crossSiteRefusal(req);
  if (refused) return refused;

  if (!demoEnvOn() || !(await isDemo())) return authProxy(req);

  const decision = demoDecision(req.method, req.nextUrl.pathname);
  if (decision === "block") {
    return noIndex(NextResponse.json(demoBlockedBody(), { status: 403 }));
  }
  if (decision === "simulate") {
    // Reported as done, and nothing is stored (registering a push device).
    return noIndex(
      NextResponse.json({ success: true, demo: true, message: "Not stored in the demo" }),
    );
  }
  // Let through, and able to change data: the next reset has something to undo.
  if (countsAsDemoWrite(req.method, req.nextUrl.pathname)) noteDemoWrite();
  return noIndex(withDemoVisitorCookie(req, await authProxy(req)));
}

/**
 * The demo's sign-in page gives a browser its random visitor id, once: the "demo" sign-in
 * reads it to find the visitor's own account again (lib/demo/session.ts). httpOnly, so page
 * scripts never see it. Every other request is left as it is.
 */
function withDemoVisitorCookie(req: NextRequest, response: NextResponse): NextResponse {
  if (req.method !== "GET" || req.nextUrl.pathname !== "/auth/login") return response;
  if (parseVisitorKey(req.cookies.get(DEMO_VISITOR_COOKIE)?.value)) return response;
  response.cookies.set(DEMO_VISITOR_COOKIE, newVisitorKey(), {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: DEMO_VISITOR_COOKIE_MAX_AGE_S,
  });
  return response;
}

function noIndex(response: NextResponse): NextResponse {
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

/**
 * Proxy for optimistic authentication checks
 *
 * Next.js recommends using proxy ONLY for:
 * 1. Optimistic checks (cookie-based, fast)
 * 2. Redirecting users based on auth state
 * 3. Protecting static routes
 *
 * For secure checks, use the Data Access Layer (DAL) in your API routes,
 * Server Components, and Server Actions.
 */
async function authProxy(req: NextRequest): Promise<NextResponse> {
  const { pathname, searchParams } = req.nextUrl;
  const isDev = process.env.NODE_ENV !== "production";

  // 0. A command-line token (`Bearer flc_…`, OpenEMR plan Phase 8 → CD5) only reaches the
  // data-exchange and command-line routes, which check its scope; every other route refuses it.
  if (pathname.startsWith("/api/") && isCliBearer(req.headers.get("authorization")) && !cliTokenAllowedPath(pathname)) {
    return NextResponse.json({ error: CLI_NOT_ON_THIS_ROUTE }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  // 1. Define public routes that don't require authentication
  const publicRoutes = [
    "/api/auth",
    "/auth",
    "/rx-order",
    "/create-med-evac-patient",
    "/med-evac-patient-table",
    "/med-evac-home",
    "/med-evac-audit-log",
    "/api/med-evac-patient",
    "/api/med-evac-audit-logs",
    "/about",
    "/new-patient",
    "/call",
    "/new-patient/telegram",
    "/telegram-patient",
    "/api/patient/telegram-intake",
    "/api/telegram-intake-form",
    "/api/patient/new/telegram",
    // Patient-facing video call join. Gated on a signed, expiring invite token
    // rather than a session; the webhook is authenticated by LiveKit's request
    // signature. Both verify their own caller — see app/api/video-call/.
    "/api/video-call/join",
    "/api/video-call/webhook",
    // Also patient-facing, also session-less. `photo-consent` is gated on the
    // same invite token as `join`; `capture` is gated on a 90-second token that
    // only an authenticated clinician can mint. Neither trusts a caller-supplied
    // patient id — see app/api/video-call/.
    "/api/video-call/photo-consent",
    "/api/video-call/capture",
    // Lists and deletes the captures from the caller's own call. Covers
    // /media/delete by prefix.
    "/api/video-call/media",
    "/admin-signup",
    "/api/admin-signup",
    "/api/admin/validate-verification-access",
    "/api/admin/verify-user-code",
    "/api/upload-license",
    // Organization name, logo and legal documents: shown on the login page,
    // patient pages and the iPhone app before sign-in. Read-only.
    "/api/org",
    "/patient-privacy",
    // Patient portal (docs/features/patient-portal/): pages under /portal/ and the portal and bot
    // APIs. Each route checks its own caller: the portal cookie (requirePortalSession) or the
    // service key (bot routes). Trailing slashes so /portal-prototype or /portalx don't match.
    "/portal/",
    "/api/portal/",
    "/api/portal-bot/",
    // The push gateway's address check (docs/features/push-gateway/contract.md, Registration):
    // answers a registration challenge's token while one is open, 404 otherwise. Only this
    // folder: nothing else under /.well-known/ opens.
    "/.well-known/firstline-push/",
    // The page for local staff (docs/features/anesthesia/drugs-on-a-mission, phase DR5): a link
    // with a random id, behind a six-digit code. The page shows nothing by itself; its two routes
    // check the code, then a short-lived proof for that one link (lib/anesthesia/drugReports.ts).
    // Trailing slashes, so nothing else that starts with the same letters opens.
    "/mission-drugs/",
    "/api/mission-drug-report/",
  ];

  // Check if the current path matches any of the public routes
  const isPublicRoute =
    publicRoutes.some((route) => pathname.startsWith(route)) ||
    // Patient portal home. Exact, so nothing else that starts with /portal opens.
    pathname === "/portal" ||
    // "Use the app" page (QR code and app link). Exact, so it can't open
    // anything else that happens to start with /app.
    pathname === "/app" ||
    // First-run setup wizard. The page itself sends visitors to sign-in once
    // the database has users, and its API routes check the same thing.
    pathname === "/setup" ||
    // Admin sign-in for outside services such as Zitadel. The page reads
    // ?interaction= and its API (/api/oidc/interaction) checks the sign-in.
    pathname === "/oidc/login" ||
    // Health check for installers and uptime monitors (no details returned).
    pathname === "/api/health" ||
    // The `firstline` command line (OpenEMR plan, Phase 8 → CD1, CF12): the bundled file built into
    // the image's public/cli/, downloaded before anyone has a key. Holds no data or settings.
    // Exact, so nothing else under /cli opens.
    pathname === CLI_DOWNLOAD_PATH ||
    // Read-only FHIR API (OpenEMR plan, Phase 7): server-to-server; each request checks its own
    // bearer token, see app/api/fhir/. Answers 404 everywhere until an admin registers a client.
    isFhirApiPath(pathname);

  // Also allow static files
  const isStaticFile = isPublicStaticFile(pathname); // see lib/publicFiles.ts

  // Allow all public routes and static files to pass through
  if (isPublicRoute || isStaticFile) {
    return NextResponse.next();
  }

  // 2. Handle special telegram API routes with FIRSTLINE_SERVICE_KEY
  const isTelegramApiRoute = pathname.startsWith("/api/telegram-thread");
  if (isTelegramApiRoute) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const providedKey = authHeader.substring(7);
      if (constantTimeEqual(providedKey, process.env.FIRSTLINE_SERVICE_KEY)) {
        return NextResponse.next();
      }
    }
    // For telegram routes, let them through to the API handler
    // The API handler will do the secure check
    return NextResponse.next();
  }

  // 3. Redirect reset-password requests to login page with code
  if (pathname === "/reset-password" && searchParams.has("code")) {
    return NextResponse.redirect(
      new URL(`/auth/login?code=${searchParams.get("code")}`, req.url),
    );
  }

  // 4. Perform optimistic check using cookie-based session
  // NOTE: This ONLY checks for NextAuth cookies (web clients)
  // Mobile clients will pass through to API handlers where secure checks happen
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });

  // 5. For API routes, let them through to the handler
  // The API route handler will do the secure authentication check using the DAL
  if (pathname.startsWith("/api")) {
    return NextResponse.next();
  }

  // 6. Admin pages: a first filter for the UI only. The cookie's isAdmin is
  // re-read from the database on every session read (lib/auth.ts jwt
  // callback), and the decision itself is made again from the database by
  // each admin page (requireAdmin in lib/dal.ts) and every /api/admin route.
  if (pathname.startsWith("/adminDashboard") || pathname.startsWith("/admin")) {
    // Signed out on the admin page (a notice's /admin?section=<id> link): sign in first, then
    // come back to the same section. Only the section's own parts are carried (lib/signInReturn.ts).
    if (!token && pathname === "/admin") {
      const login = new URL("/auth/login", req.url);
      login.searchParams.set("next", adminReturnPath(searchParams));
      return NextResponse.redirect(login);
    }
    if (!token || !token.isAdmin) {
      if (isDev) console.log("🔒 [Proxy] ❌ Not admin, redirecting to home");
      return NextResponse.redirect(new URL("/", req.url));
    }
  }

  // 7. For all other protected pages, redirect to login if no session.
  // Telegram notice links (/go/<id>) come back to where they pointed.
  // On a phone the page first offers to open the app instead (the app signs
  // itself in), unless they chose "Continue in browser" (?web=1).
  if (
    !token &&
    /^\/go\/[0-9a-f-]{36}$/.test(pathname) &&
    isPhone(req.headers.get("user-agent")) &&
    searchParams.get("web") !== "1"
  ) {
    return NextResponse.next();
  }
  // The Verify-Auth tool (administrators only), opened from the phone's admin
  // card in a browser that may not be signed in yet, comes back there too.
  if (!token && (/^\/go\/[0-9a-f-]{36}$/.test(pathname) || pathname === "/verify-auth")) {
    const login = new URL("/auth/login", req.url);
    login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }
  if (!token) {
    if (isDev) console.log("🔒 [Proxy] ❌ No session, redirecting to login:", pathname);
    return NextResponse.redirect(new URL("/auth/login", req.url));
  }

  return NextResponse.next();
}

// Routes Proxy should run on
// Exclude: _next/static, _next/image and the favicon. Other files (images
// included) go through isPublicStaticFile above, so only real files skip the
// session check. Every API address runs here too, whatever it ends in, so the
// demo policy above sees it.
// File upload routes are the one exception: while the proxy runs on a request,
// Next holds the whole body in memory and cuts it at proxyClientMaxBodySize
// (10 MB). Each of those routes checks its own caller and size limit, and asks
// the demo policy itself (demoBlockForUpload in lib/demo/uploadGate.ts).
// proxy.uploads.test.ts finds every route that reads an upload and fails until
// its address is listed here; uploadGate.test.ts fails until it calls that check.
// Only data-exchange/jobs takes a command-line key (step 0 lets it through there
// too), see proxy.cli.test.ts.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/(?:feedback|upload-license|setup/upload-and-preview|user/upload-photo|video-call/capture|admin/POST/(?:backups/upload|backups/upload-encrypted|org-logo)|admin/data-exchange/jobs|notifications/admin/upload-image|patient/[^/]+/upload-photo|internal-messages/[^/]+/upload-(?:audio|document|photo)|missions/[^/]+/upload-(?:attachment|hospital-image)|telegram-thread/[^/]+/upload-(?:audio|photo)|video-call/[^/]+/upload-audio)/?$).*)",
  ],
};
