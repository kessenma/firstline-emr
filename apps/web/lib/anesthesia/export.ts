// lib/anesthesia/export.ts
// The anesthesia record in a patient's export (GET /api/patient/{id}/export): every case of the
// patient with what was charted on it, struck entries included and marked as such.
//
// Anonymous leaves out who: staff, authors, who struck, signed or charted, account and device
// ids, who called a dose out, a witness, the hospital, and the text of a handover or take-over
// (it is two names). What was done and when stays, as it does for notes. Pure; the route loads the rows (loadChartPdf.ts).
import { CHARTING_EVENT_KINDS, type CaseRecordResponse } from "@firstline/shared/anesthesia";

export type ExportAnesthesiaCase = CaseRecordResponse;

type Named = {
  authorId: string | null;
  authorName: string;
  deviceId: string;
  struckById: string | null;
  struckByName: string | null;
  uploadedById: string | null;
};

function withoutWho<T extends Named>(row: T): T {
  return { ...row, authorId: null, authorName: "", deviceId: "", struckById: null, struckByName: null, uploadedById: null };
}

export function serializeAnesthesia(
  records: readonly CaseRecordResponse[] | null | undefined,
  mode: "full" | "anon",
): ExportAnesthesiaCase[] {
  const list = records ?? [];
  if (mode === "full") return [...list];
  return list.map((record) => ({
    case: {
      ...record.case,
      hospital: null,
      chartingUserId: null,
      chartingUserName: null,
      chartingDeviceId: null,
      createdById: null,
      createdByName: "",
      deviceId: "",
      signedById: null,
      signedByName: null,
    },
    staff: [],
    // A charting event's text is "A handed charting to B": names only, so it goes.
    events: record.events.map((e) => ({ ...withoutWho(e), detail: CHARTING_EVENT_KINDS.includes(e.kind) ? null : e.detail })),
    doses: record.doses.map((d) => ({ ...withoutWho(d), calledOutBy: null })),
    fluids: record.fluids.map(withoutWho),
    readings: record.readings.map(withoutWho),
    checklists: record.checklists.map(withoutWho),
    controlledDrugs: record.controlledDrugs.map((d) => ({ ...withoutWho(d), witnessUserId: null, witnessName: null })),
    assessments: record.assessments.map(withoutWho),
  }));
}
