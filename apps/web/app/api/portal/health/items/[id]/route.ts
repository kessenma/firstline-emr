// apps/web/app/api/portal/health/items/[id]/route.ts
//
// PATCH (Phase 9) `{text?, reaction?, doseText?, status?: "inactive"}` on one of the signed-in
// patient's own allergies or medicines (lib/portal/editWrites.ts):
//   - change the name, an allergy's reaction or a medicine's dose → 200 `{item}`
//   - stop a medicine (`status: "inactive"`) → 200 `{item}`
//   - remove an allergy (`status: "inactive"` on an allergy) → 202
//     `{request: "sent_to_care_team"}`: the care team gets the message "I'm not allergic to <X>
//     any more" from the patient and the allergy stays (R2-Q1).
// Written through updateListItem with the patient as the actor, so the change is recorded.
// Another patient's item, a problem (read only), an inactive item, "no known allergies" and an
// unknown id all get the same 404. 400 with the problem of each field in the patient's language;
// 401 without a live session; 403 for a write from another origin.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody, PortalListItem } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { portalLanguageOf } from "@/lib/portal/documents";
import { parseItemUpdate, problemTexts, toPortalItem, type PortalEditErrorBody } from "@/lib/portal/edits";
import { changePortalItem } from "@/lib/portal/editWrites";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function PATCH(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const { id } = await props.params;
    const parsed = parseItemUpdate(await jsonObject(request));
    const language = await portalLanguageOf(auth.session);
    if (!parsed.ok) {
      return NextResponse.json<PortalEditErrorBody>(
        { code: "bad_request", fields: problemTexts("health", parsed.problems, language) },
        { status: 400, headers: NO_STORE },
      );
    }
    const result = await changePortalItem(auth.session, id, parsed.value);
    switch (result.kind) {
      case "not_found":
        return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404, headers: NO_STORE });
      case "refused":
        return NextResponse.json<PortalEditErrorBody>(
          { code: "bad_request", fields: problemTexts("health", result.problems, language) },
          { status: 400, headers: NO_STORE },
        );
      case "requested":
        return NextResponse.json({ request: "sent_to_care_team" as const }, { status: 202, headers: NO_STORE });
      case "updated":
        return NextResponse.json<{ item: PortalListItem }>({ item: toPortalItem(result.row, language) }, { headers: NO_STORE });
    }
  } catch (error) {
    console.error("[portal health items] change failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not save the change" }, { status: 500 });
  }
}
