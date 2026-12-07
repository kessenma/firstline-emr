// app/api/org/legal/[kind]/route.ts
//
// Public: a published legal document (or the built-in text) for readers who
// aren't signed in: the login page, signup, the intake form and the app.
// ?lang=Arabic picks a language for patient documents; staff ones are English.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { isLegalDocumentKind, toPatientLanguage } from "@firstline/shared/org";
import { getPublishedLegalDocument } from "@/lib/org/legal";

export async function GET(request: NextRequest, context: { params: Promise<{ kind: string }> }) {
  const { kind } = await context.params;
  if (!isLegalDocumentKind(kind)) {
    return NextResponse.json({ message: "Unknown document" }, { status: 404 });
  }
  const language = toPatientLanguage(request.nextUrl.searchParams.get("lang"));
  const document = await getPublishedLegalDocument(kind, language);
  return NextResponse.json(document, { headers: { "Cache-Control": "no-store" } });
}
