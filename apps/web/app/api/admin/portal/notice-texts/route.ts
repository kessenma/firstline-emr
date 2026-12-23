// app/api/admin/portal/notice-texts/route.ts
//
// The Telegram notice's words (docs/features/patient-portal/contract.md → Staff side):
// GET ?scope=org|<missionId> answers {choice, basedOn, texts} plus `followsOrganization` and the
// organization's choice (a mission without its own text uses it); PUT the same scope with
// {choice, basedOn, texts} saves the choice and, when `texts` is sent, every language's own text
// (a language left out uses the boilerplate). Each text passes checkNoticeText: `{clinic}` is
// the only placeholder, no web address. A mission may send `choice: null` to use the
// organization's text again. Admins only.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/org/http";
import { isValidUuid } from "@/lib/validation";
import { errorSummary } from "@/lib/errorSummary";
import { readNoticeTexts, saveNoticeTexts } from "@/lib/portal/notices/noticeTexts";
import { parseNoticeTextsInput } from "@/lib/portal/notices/texts";

const noStore = { "Cache-Control": "no-store" };

/** "org", a mission id, or null for anything else. */
function scopeOf(request: NextRequest): "org" | string | null {
  const scope = request.nextUrl.searchParams.get("scope") ?? "org";
  if (scope === "org") return "org";
  return isValidUuid(scope) ? scope : null;
}

const notFound = () => NextResponse.json({ message: "Mission not found" }, { status: 404 });

export async function GET(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const scope = scopeOf(request);
  if (!scope) return notFound();
  try {
    const answer = await readNoticeTexts(scope);
    return answer ? NextResponse.json(answer, { headers: noStore }) : notFound();
  } catch (error) {
    console.error("[admin][portal][notice-texts][GET]", errorSummary(error));
    return NextResponse.json({ message: "Could not read the notice texts." }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const scope = scopeOf(request);
  if (!scope) return notFound();
  const parsed = parseNoticeTextsInput(await request.json().catch(() => null), scope === "org" ? "org" : "mission");
  if (!parsed.ok) {
    return NextResponse.json({ message: "Check the highlighted fields.", errors: parsed.errors }, { status: 400 });
  }
  try {
    const saved = await saveNoticeTexts(scope, parsed.patch, session.userId);
    return saved ? NextResponse.json(saved, { headers: noStore }) : notFound();
  } catch (error) {
    console.error("[admin][portal][notice-texts][PUT]", errorSummary(error));
    return NextResponse.json({ message: "Could not save the notice texts." }, { status: 500 });
  }
}
