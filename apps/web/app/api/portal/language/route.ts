// apps/web/app/api/portal/language/route.ts
//
// POST {language, scope: "session" | "profile"} → PortalSessionInfo (contract → Patient portal
// API, Phase 5; README → Switching language). "session": this sign-in only. "profile": writes
// `patients.language` (recorded in the chart change record as the patient) and clears this
// sign-in's own choice (lib/portal/language.ts). 400 for a language that isn't one of the 8.

import { NextResponse, type NextRequest } from "next/server";
import { isPatientLanguage } from "@firstline/shared/org";
import type { PortalErrorBody, PortalSessionInfo } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { switchPortalLanguage } from "@/lib/portal/language";
import { portalSessionInfo } from "@/lib/portal/session/info";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const body = await jsonObject(request);
    const language = body?.language;
    const scope = body?.scope;
    if (!isPatientLanguage(language) || (scope !== "session" && scope !== "profile")) {
      return NextResponse.json<PortalErrorBody>({ code: "bad_request" }, { status: 400 });
    }
    const switched = await switchPortalLanguage({
      patientId: auth.session.patientId,
      sessionId: auth.session.sessionId,
      language,
      scope,
    });
    if (!switched) return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404 });
    const info = await portalSessionInfo({ ...auth.session, language: switched.sessionLanguage });
    return NextResponse.json<PortalSessionInfo>(info, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[portal language] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not change the language" }, { status: 500 });
  }
}
