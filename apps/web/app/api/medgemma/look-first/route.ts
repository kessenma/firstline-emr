// apps/web/app/api/medgemma/look-first/route.ts
//
// The "look first" flag (docs/features/medgemma/telehealth.md, request (d); Beta):
//   GET  the ids of the patients that carry the mark now: flagged by MedGemma for their current
//        details and still not triaged (no specialty, no priority). The web dashboard and the
//        phone move them to the top of the patients to triage and show "Look first". No reason
//        is kept or sent, and nothing about the patient changes.
// Triage and admins only (the people who triage), and only patients the caller may list (the
// demo space rule; every patient on an organization's server). Empty while MedGemma is not
// connected or the admin switched the flag off.
import { NextRequest, NextResponse } from "next/server";
import { isTriage } from "@firstline/shared/user";
import { patients } from "@/db/schema";
import { verifySessionFromRequest } from "@/lib/dal";
import { demoSpaceFilter } from "@/lib/demo/spaceFilter";
import { errorSummary } from "@/lib/errorSummary";
import { medgemmaConnection } from "@/lib/medgemma/config";
import { lookFirstPatientIds } from "@/lib/medgemma/lookFirst";
import { readMedGemmaSettings } from "@/lib/medgemma/settings";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

export async function GET(request: NextRequest) {
  const session = await verifySessionFromRequest(request);
  if (!session) return json({ error: "Unauthorized" }, 401);
  if (!session.isAdmin && !isTriage(session.accountType)) {
    return json({ error: "Only triage and admins see MedGemma's flags" }, 403);
  }
  try {
    if (!medgemmaConnection()) return json({ patientIds: [] });
    const s = await readMedGemmaSettings();
    if (!s.lookFirstOn) return json({ patientIds: [] });
    return json({ patientIds: await lookFirstPatientIds(demoSpaceFilter(patients.demoSpace, session)) });
  } catch (error) {
    console.error("[medgemma] could not read the look-first flags:", errorSummary(error));
    return json({ error: "Could not read MedGemma's flags" }, 500);
  }
}
