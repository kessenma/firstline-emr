// proxy.ts
import { isPhone } from "@/lib/staff-bot/openInApp";
import { demoEnvOn, isDemo } from "@/lib/demo/config";
import { demoDecision } from "@/lib/demo/policy";
import { noteDemoWrite } from "@/lib/demo/activity";
import { countsAsDemoWrite } from "@/lib/demo/resetPlan";
import { demoBlockedBody } from "@firstline/shared/demo";
import { NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import type { NextRequest } from "next/server";

/**
 * Every request passes here first. On a demo server (and only there) it is
 * checked against the demo policy before anything else: a request the demo
 * doesn't allow is answered here and never reaches its route, and every
 * answer is marked "noindex" (docs/features/demo-mode-contract.md, 3 and 7).
 *
 * Without DEMO_MODE this is one comparison and then the proxy as it always
 * was: no database call, no header, no other change.
 */
export async function proxy(req: NextRequest) {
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
  return noIndex(await authProxy(req));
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
    "/api/patient/validate-telegram-access",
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
  ];

  // Check if the current path matches any of the public routes
  const isPublicRoute =
    publicRoutes.some((route) => pathname.startsWith(route)) ||
    // "Use the app" page (QR code and app link). Exact, so it can't open
    // anything else that happens to start with /app.
    pathname === "/app" ||
    // First-run setup wizard. The page itself sends visitors to sign-in once
    // the database has users, and its API routes check the same thing.
    pathname === "/setup" ||
    // Health check for installers and uptime monitors (no details returned).
    pathname === "/api/health";

  // Also allow static files
  const isStaticFile = pathname.match(/\.(.*)$/);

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
      if (providedKey === process.env.FIRSTLINE_SERVICE_KEY) {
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
  if (!token && /^\/go\/[0-9a-f-]{36}$/.test(pathname)) {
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
// Exclude: _next/static, _next/image, favicon, other static files
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.png$|.*\\.jpg$|.*\\.jpeg$|.*\\.gif$|.*\\.svg$|.*\\.ico$).*)",
    // Every API address, whatever it ends in: the demo policy above must see
    // a request even when its last segment looks like an image name. The
    // proxy itself lets such a request straight through, as before.
    "/api/:path*",
  ],
};
