// Docs: https://docs.firstline.care/clinicians/anesthesia/drugs-on-a-mission/
// app/api/anesthesia/drug-reports/route.ts
// Reports from the clinic, for the people who keep a mission's drugs sheet
// (docs/features/anesthesia/drugs-on-a-mission, phase DR5).
//
// GET ?missionId=              the sheet's links and their reports, newest first.
// GET ?missionId=&reportId=    the sends of one link that a later send took the place of.
// POST { action: "make" }      a link for one named person (`forName`, `forRole`, `days` 3, 7 or
//                              14). The answer holds the link and its six-digit code, this once.
// POST { action: "take" }      takes one line (`key`, with `amount` when the number is typed
//                              again in the row's unit) or every line (`all: true`) of a report
//                              (`reportId`) onto the sheet, through the sheet's own save.
// POST { action: "set_aside" } sets a sent report aside. Nothing is written to the sheet.
// POST { action: "end" }       ends a link.
//
// `missionId` left out or `org`: the organization's own sheet (an organization without missions).
//
// Who gets an answer is the sheet's ONE rule, lib/anesthesia/drugSheet.ts (`sheetAccess`), asked
// in lib/anesthesia/drugReports.ts for every method and every action: the people who keep the
// mission's sheet (its move `keep`). Someone who reads the sheet and does not keep it is refused
// exactly as the sheet's own save refuses them (403, the same sentence). Anyone else gets the
// answer of a mission that does not exist, and so does a report of another mission or of
// another demo space. The gate is the record's own (featureGate): not signed in is 401, the
// record switched off is 403, before anything the caller sent is read.

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { SHEET_KEEP_REFUSED_MESSAGE, camelKeys, isUuid } from "@firstline/shared/anesthesia";
import { missionIdOf } from "@firstline/shared/my-cases";
import { DRUG_REPORT_PAGE_PREFIX, type DrugReportMadeResponse, type DrugReportTakeResponse, type DrugReportsResponse } from "@/lib/anesthesia/drugReportSend";
import { closeDrugReport, makeDrugReport, readDrugReports, readEarlierSends, takeFromDrugReport, type KeeperRefusal } from "@/lib/anesthesia/drugReports";
import { NOT_FOUND, anesthesiaErrorResponse, badRequest, featureGate, readJson, refuse } from "@/lib/anesthesia/http";
import { getServerBaseUrl } from "@/lib/org/serverUrl";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** The mission a request names: null for the organization's own, undefined for an id that is none. */
function missionOf(value: unknown): string | null | undefined {
  const id = missionIdOf(value);
  if (id === null) return null;
  return isUuid(id) ? id.toLowerCase() : undefined;
}

function refused(no: KeeperRefusal): NextResponse {
  if ("message" in no) return no.why === "conflict" ? refuse("id_conflict", no.message) : badRequest([no.message]);
  return no.why === "not_found" ? NOT_FOUND() : refuse("not_allowed", SHEET_KEEP_REFUSED_MESSAGE);
}

export async function GET(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const missionId = missionOf(request.nextUrl.searchParams.get("missionId"));
    if (missionId === undefined) return NOT_FOUND();
    const reportId = request.nextUrl.searchParams.get("reportId");
    if (reportId !== null) {
      if (!isUuid(reportId)) return NOT_FOUND();
      const earlier = await readEarlierSends(missionId, reportId.toLowerCase(), gate.session);
      return earlier.ok ? NextResponse.json({ earlier: earlier.earlier }, { headers: NO_STORE }) : refused(earlier);
    }
    const read = await readDrugReports(missionId, gate.session);
    return read.ok ? NextResponse.json(read.response satisfies DrugReportsResponse, { headers: NO_STORE }) : refused(read);
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-reports GET");
  }
}

export async function POST(request: NextRequest) {
  try {
    const gate = await featureGate(request);
    if (!gate.ok) return gate.response;
    const body = camelKeys(await readJson(request));
    if (!body) return badRequest(["The body must be an object."]);
    const missionId = missionOf(body.missionId);
    if (missionId === undefined) return NOT_FOUND();
    const byName = gate.actor.name ?? "Someone";
    if (body.action === "make") {
      const made = await makeDrugReport(missionId, { forName: body.forName, forRole: body.forRole, days: body.days }, gate.session, byName);
      if (!made.ok) return refused(made);
      const answer: DrugReportMadeResponse = {
        ...made.response,
        made: { id: made.made.id, link: `${getServerBaseUrl()}${DRUG_REPORT_PAGE_PREFIX}${made.made.linkId}`, code: made.made.code },
      };
      return NextResponse.json(answer, { headers: NO_STORE });
    }
    if (!isUuid(body.reportId)) return NOT_FOUND();
    const reportId = body.reportId.toLowerCase();
    if (body.action === "take") {
      const which = body.all === true ? ({ all: true } as const) : typeof body.key === "string" ? ({ all: false, key: body.key, amount: body.amount } as const) : null;
      if (!which) return badRequest(["Send all: true, or the key of one line."]);
      const taken = await takeFromDrugReport(missionId, reportId, which, gate.session, byName);
      return taken.ok ? NextResponse.json(taken.response satisfies DrugReportTakeResponse, { headers: NO_STORE }) : refused(taken);
    }
    if (body.action === "set_aside" || body.action === "end") {
      const closed = await closeDrugReport(missionId, reportId, body.action, gate.session, byName);
      return closed.ok ? NextResponse.json(closed.response satisfies DrugReportsResponse, { headers: NO_STORE }) : refused(closed);
    }
    return badRequest(["action must be make, take, set_aside or end."]);
  } catch (error) {
    return anesthesiaErrorResponse(error, "drug-reports POST");
  }
}
