// apps/web/app/api/portal/health/items/route.ts
//
// POST (Phase 9) `{kind: "allergy" | "medication", text, reaction?, doseText?}` → `{item}`: the
// signed-in patient adds an allergy or a medicine to their own chart. Written through
// createListItems with source `patient` and the patient as the actor (lib/portal/editWrites.ts),
// so the chart shows "From patient" and History names them; the care team is told. The id is
// made by the database: a request can't name a row. 400 with the problem of each field in the
// patient's language; 401 without a live session; 403 for a write from another origin.

import { NextResponse, type NextRequest } from "next/server";
import type { PortalErrorBody, PortalListItem } from "@firstline/shared/patient-portal";
import { errorSummary } from "@/lib/errorSummary";
import { portalLanguageOf } from "@/lib/portal/documents";
import { parseNewItem, problemTexts, toPortalItem, type PortalEditErrorBody } from "@/lib/portal/edits";
import { addPortalItem } from "@/lib/portal/editWrites";
import { requirePortalSession } from "@/lib/portal/session/read";
import { jsonObject, refuseForeignOrigin } from "@/lib/portal/session/requestChecks";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest) {
  const refused = refuseForeignOrigin(request);
  if (refused) return refused;
  try {
    const auth = await requirePortalSession(request);
    if (!auth.ok) return auth.response;
    const parsed = parseNewItem(await jsonObject(request));
    const language = await portalLanguageOf(auth.session);
    if (!parsed.ok) {
      return NextResponse.json<PortalEditErrorBody>(
        { code: "bad_request", fields: problemTexts("health", parsed.problems, language) },
        { status: 400, headers: NO_STORE },
      );
    }
    const row = await addPortalItem(auth.session, parsed.value);
    if (!row) return NextResponse.json<PortalErrorBody>({ code: "not_found" }, { status: 404, headers: NO_STORE });
    return NextResponse.json<{ item: PortalListItem }>({ item: toPortalItem(row, language) }, { headers: NO_STORE });
  } catch (error) {
    console.error("[portal health items] add failed:", errorSummary(error));
    return NextResponse.json({ error: "Could not save the change" }, { status: 500 });
  }
}
