// app/api/admin/GET/legal-documents/route.ts
//
// No query: status of every document and language.
// ?kind=&language=: one document's draft and version history.
// ?versionId=: one published version's text.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { isLegalDocumentKind, isPatientLanguage } from "@firstline/shared/org";
import { getLegalDocumentDetail, getLegalVersion, listLegalDocuments } from "@/lib/org/legal";
import { getOrgProfile } from "@/lib/org/profile";
import { placeholderValues } from "@/lib/org/legal";
import { requireAdmin } from "@/lib/org/http";

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const params = request.nextUrl.searchParams;
  try {
    const versionId = params.get("versionId");
    if (versionId) {
      const version = await getLegalVersion(versionId);
      if (!version) return NextResponse.json({ message: "Not found" }, { status: 404 });
      return NextResponse.json({
        version: {
          id: version.id,
          version: version.version,
          content: version.content,
          checkboxes: version.checkboxes,
          effectiveAt: version.effectiveAt.toISOString(),
          publishedAt: version.publishedAt.toISOString(),
        },
      });
    }
    const kind = params.get("kind");
    const language = params.get("language");
    if (kind || language) {
      if (!isLegalDocumentKind(kind) || !isPatientLanguage(language)) {
        return NextResponse.json({ message: "Unknown document" }, { status: 400 });
      }
      const [detail, profile] = await Promise.all([getLegalDocumentDetail(kind, language), getOrgProfile()]);
      return NextResponse.json({ document: detail, values: placeholderValues(profile) });
    }
    return NextResponse.json({ documents: await listLegalDocuments() });
  } catch (error) {
    console.error("[admin][legal-documents][GET]", error);
    return NextResponse.json({ message: "Could not load legal documents." }, { status: 500 });
  }
}
