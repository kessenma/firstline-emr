// app/api/demo/leave/route.ts
//
// POST: "Leave the demo" (docs/features/demo-per-visitor.md). Public, like entering. The phone
// sends `visitor`, the random id it kept; the web sends nothing and the server reads the
// browser's fl_demo_visitor cookie instead (and clears it in the answer). The copies that id
// found are let go: the id finds them no more, their sessions end, and the accounts go at the
// next cleanup. The client forgets the id too, so its next entry starts with a new copy.
//
//   200 { ok: true, left: <number of copies let go> }   (0 for an id that finds nothing)
//   400 { error }                                       no id, or not one the server makes
//   404                                                 not a demo server
//
// The id is the only thing that names a copy, and only the visitor holds it. Logic and its
// tests: lib/demo/leave.ts.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { leaveDemo, DEMO_VISITOR_COOKIE } = await import("@/lib/demo/leave");
  const { forgetVisitor } = await import("@/lib/demo/visitors");

  const outcome = await leaveDemo({
    bodyText: await request.text(),
    cookieHeader: request.headers.get("cookie"),
    forget: forgetVisitor,
  });
  const response = NextResponse.json(outcome.body, { status: outcome.status });
  if (outcome.clearCookie) {
    response.cookies.set(DEMO_VISITOR_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 0,
    });
  }
  return response;
}
