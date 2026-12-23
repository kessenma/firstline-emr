// apps/web/app/api/portal/me/route.ts
//
// GET → PortalMe (contract → Patient portal API, Phase 5): details, devices signed in (this one
// first), whether Telegram notices reach the patient, and the care team who can read the
// messages (lib/portal/me.ts). 401 without a live session.
//
// PATCH (Phase 9) `Partial<{phone, email, city, country, occupation}>` → PortalMe. The patient's
// own details only, written through applyPatientDetails as the patient (lib/portal/editWrites.ts),
// so the change is recorded and the care team told. A name, a date of birth or any other field:
// 400 with "ask the care team" (lib/portal/edits.ts). 403 for a write from another origin.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody, PortalMe } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { portalLanguageOf } from "@/lib/portal/documents";
import { parseDetailsUpdate, problemTexts, type PortalEditErrorBody } from "@/lib/portal/edits";
import { savePortalDetails } from "@/lib/portal/editWrites";
import { readPortalMe } from "@/lib/portal/me";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest) {
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const me = await readPortalMe(auth.session);
    if (!me) return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404 });
    return NextResponse.json<PortalMe>(me, { headers: NO_STORE });
  } catch (error) {
    console.error("[portal me] failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not read your details" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const parsed = parseDetailsUpdate(await jsonObject(request));
    if (!parsed.ok) {
      const language = await portalLanguageOf(auth.session);
      return NextResponse.json<PortalEditErrorBody>(
        { code: "bad_request", fields: problemTexts("me", parsed.problems, language) },
        { status: 400, headers: NO_STORE },
      );
    }
    const saved = await savePortalDetails(auth.session, parsed.value);
    const me = saved ? await readPortalMe(auth.session) : null;
    if (!me) return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404, headers: NO_STORE });
    return NextResponse.json<PortalMe>(me, { headers: NO_STORE });
  } catch (error) {
    console.error("[portal me] save failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not save your details" }, { status: 500 });
  }
}
