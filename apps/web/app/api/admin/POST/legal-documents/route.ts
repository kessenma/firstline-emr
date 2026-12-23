// Docs: https://docs.firstline.care/admin/organization/
// app/api/admin/POST/legal-documents/route.ts
//
// One route, several actions on a document (kind + language):
//   save          save the draft (markdown, checkboxes)
//   boilerplate   replace the draft with the built-in boilerplate
//   check         mark a translation as checked (or not) by a native speaker
//   publish       publish the draft as a new version
//   republish     publish again every document whose organization details changed

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { isLegalDocumentKind, isPatientLanguage } from "@firstline/shared/org";
import {
  LegalDocumentError,
  publishDraft,
  republishWithNewDetails,
  saveDraft,
  setTranslationChecked,
  startFromBoilerplate,
} from "@/lib/org/legal";
import { requireAdmin } from "@/lib/org/http";

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ message: "Expected JSON." }, { status: 400 });
  const action = body.action;

  try {
    if (action === "republish") {
      const count = await republishWithNewDetails(session.userId);
      return NextResponse.json({ ok: true, count });
    }

    const { kind, language } = body;
    if (!isLegalDocumentKind(kind) || !isPatientLanguage(language)) {
      return NextResponse.json({ message: "Unknown document" }, { status: 400 });
    }

    switch (action) {
      case "save": {
        const result = await saveDraft(
          kind,
          language,
          {
            markdown: body.markdown as string,
            checkboxes: body.checkboxes,
            expectedUpdatedAt: body.expectedUpdatedAt as string | null | undefined,
            force: body.force === true,
          },
          session.userId,
        );
        if (result.conflict) {
          return NextResponse.json({ ok: false, conflict: result.conflict }, { status: 409 });
        }
        return NextResponse.json({ ok: true });
      }
      case "boilerplate":
        await startFromBoilerplate(kind, language, session.userId);
        return NextResponse.json({ ok: true });
      case "check":
        await setTranslationChecked(kind, language, body.checked === true, session.userId);
        return NextResponse.json({ ok: true });
      case "publish": {
        const version = await publishDraft(
          kind,
          language,
          {
            effectiveAt: (body.effectiveAt as string | null) ?? null,
            requiresReacceptance: body.requiresReacceptance === true,
            confirmUnchecked: body.confirmUnchecked === true,
          },
          session.userId,
        );
        return NextResponse.json({ ok: true, versionId: version.id, version: version.version });
      }
      default:
        return NextResponse.json({ message: "Unknown action" }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof LegalDocumentError) {
      return NextResponse.json(
        { message: error.message, problems: error.problems },
        { status: error.status },
      );
    }
    console.error("[admin][legal-documents][POST]", error);
    return NextResponse.json({ message: "Something went wrong." }, { status: 500 });
  }
}
