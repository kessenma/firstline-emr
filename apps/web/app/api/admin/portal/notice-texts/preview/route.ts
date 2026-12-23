// app/api/admin/portal/notice-texts/preview/route.ts
//
// POST {language, choice, basedOn?, text?} → {text, button}: the Telegram notice as a patient in
// that language gets it, with `{clinic}` filled with the organization's name
// (docs/features/patient-portal/contract.md → Staff side). `text` is the admin's own text being
// edited (checked like a save); without it, the boilerplate of `choice` (or, for `custom`, of
// `basedOn`). Stores nothing. Admins only.

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { checkNoticeText, fillNoticeText, type NoticeBoilerplate } from "@firstline/shared/patient-portal";
import { isPatientLanguage } from "@firstline/shared/org";
import { requireAdmin } from "@/lib/org/http";
import { getOrgDisplayName } from "@/lib/org/profile";
import { errorSummary } from "@/lib/errorSummary";
import { BOILERPLATES, NOTICE_TEXT_PROBLEMS, boilerplateText, openButton } from "@/lib/portal/notices/texts";

const isBoilerplate = (v: unknown): v is NoticeBoilerplate =>
  typeof v === "string" && (BOILERPLATES as readonly string[]).includes(v);

export async function POST(request: NextRequest) {
  const session = await requireAdmin(request);
  if (session instanceof NextResponse) return session;
  const body = (await request.json().catch(() => null)) as {
    language?: unknown;
    choice?: unknown;
    basedOn?: unknown;
    text?: unknown;
  } | null;
  const language = body?.language ?? "English";
  if (!isPatientLanguage(language)) {
    return NextResponse.json({ message: "Not a patient language.", errors: { language: "Not a patient language." } }, { status: 400 });
  }
  let template: string;
  if (typeof body?.text === "string" && body.text.trim() !== "") {
    const checked = checkNoticeText(body.text);
    if (!checked.ok) {
      const message = NOTICE_TEXT_PROBLEMS[checked.problem];
      return NextResponse.json({ message, errors: { text: message } }, { status: 400 });
    }
    template = checked.text;
  } else {
    const which = isBoilerplate(body?.choice) ? body.choice : isBoilerplate(body?.basedOn) ? body.basedOn : "plain";
    template = boilerplateText(which, language);
  }
  try {
    const clinic = await getOrgDisplayName();
    return NextResponse.json(
      { text: fillNoticeText(template, { clinic }), button: openButton(language).text },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[admin][portal][notice-texts][preview]", errorSummary(error));
    return NextResponse.json({ message: "Could not make the preview." }, { status: 500 });
  }
}
