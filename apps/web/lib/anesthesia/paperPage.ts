// lib/anesthesia/paperPage.ts
// A photo of a paper anesthesia record (docs/features/anesthesia/round-2/contract.md,
// "patient_media: a paper page names its case"; plan D12): a chart photo with the source
// `anesthesia_paper` and the case it belongs to. It goes through the chart's own upload route
// (app/api/patient/[id]/upload-photo), which asks here what the two form fields mean.
//
// An upload without the two fields is what it was before. A paper page is taken only when:
//   - the Beta feature is on;
//   - the caller may write to the record (the same account rule as every write to it);
//   - the case exists and belongs to the patient of the upload. A case of another patient, or
//     one that is not there, is answered like an unknown case.
// The chart rule, the demo block, the size limit and the file check of the upload route all
// still apply: this adds conditions and takes none away. A signed case takes a page too.
import { NextResponse } from "next/server";
import { ANESTHESIA_RECORD_FEATURE, featureOffMessage } from "@firstline/shared/beta-features";
import { PAPER_PAGE_SOURCE, READ_ONLY_MESSAGE, canWriteAnesthesia, isUuid } from "@firstline/shared/anesthesia";
import { db } from "@/db";
import { isBetaFeatureEnabled } from "@/lib/betaFeatures";
import type { UserSession } from "@/lib/dal";
import { NOT_FOUND, badRequest, mayOpen, refuse } from "./http";
import { getCase } from "./service";

export type PaperPage =
  | { ok: true; caseId: string | null; source: typeof PAPER_PAGE_SOURCE | null }
  | { ok: false; response: NextResponse };

const field = (form: FormData, name: string): string | null => {
  const value = form.get(name);
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
};

/** What the upload's `caseId` and `source` fields ask for, and whether this caller may have it. */
export async function paperPageOf(form: FormData, session: UserSession, patientId: string, request: Request): Promise<PaperPage> {
  const caseId = field(form, "caseId") ?? field(form, "case_id");
  const paper = field(form, "source") === PAPER_PAGE_SOURCE;
  // An ordinary chart photo: nothing changes for it.
  if (!caseId && !paper) return { ok: true, caseId: null, source: null };
  if (!caseId) return { ok: false, response: badRequest(["A paper page needs the caseId of its case."]) };
  if (!paper) return { ok: false, response: badRequest([`caseId goes only with the source ${PAPER_PAGE_SOURCE}.`]) };

  if (!(await isBetaFeatureEnabled(ANESTHESIA_RECORD_FEATURE))) {
    return { ok: false, response: refuse("feature_off", featureOffMessage(ANESTHESIA_RECORD_FEATURE)) };
  }
  if (!canWriteAnesthesia(session.accountType)) return { ok: false, response: refuse("not_allowed", READ_ONLY_MESSAGE) };
  const found = isUuid(caseId) ? await getCase(db, caseId) : null;
  if (!found || found.patientId !== patientId) return { ok: false, response: NOT_FOUND() };
  if (!(await mayOpen(session, patientId, request, found))) return { ok: false, response: NOT_FOUND() };
  return { ok: true, caseId: found.id, source: PAPER_PAGE_SOURCE };
}
