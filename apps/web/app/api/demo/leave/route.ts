// app/api/demo/leave/route.ts
//
// POST: "Leave the demo" from the phone (docs/features/demo-per-visitor.md). Public, like
// entering. The body carries `visitor`, the random id the phone kept; the copies that id found
// are let go: the id finds them no more, their sessions end, and the accounts go at the next
// cleanup. The phone forgets the id too, so its next entry starts with a new copy.
//
//   200 { ok: true, left: <number of copies let go> }   (0 for an id that finds nothing)
//   400 { error }                                       no id, or not one the server makes
//   404                                                 not a demo server
//
// The id is the only thing that names a copy, and only the visitor holds it.

export const dynamic = "force-dynamic";

import { NextResponse, type NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/demo/config";

export async function POST(request: NextRequest) {
  if (!(await isDemo())) notFound();

  const { parseVisitorKey } = await import("@/lib/demo/visitorCookie");
  const { hashVisitorKey } = await import("@/lib/demo/visitorRules");
  const { forgetVisitor } = await import("@/lib/demo/visitors");

  let body: { visitor?: unknown } | null = null;
  try {
    const text = await request.text();
    body = text.trim() === "" ? {} : JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "The request body is not valid JSON" }, { status: 400 });
  }
  const key = parseVisitorKey(body?.visitor);
  if (!key) {
    return NextResponse.json({ error: "No visitor id" }, { status: 400 });
  }

  try {
    const left = await forgetVisitor(hashVisitorKey(key), new Date());
    return NextResponse.json({ ok: true, left });
  } catch (error) {
    console.error("[demo] could not let a visitor's copy go:", error);
    return NextResponse.json({ error: "Could not leave the demo" }, { status: 500 });
  }
}
