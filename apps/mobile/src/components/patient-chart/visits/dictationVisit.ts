// apps/mobile/src/components/patient-chart/visits/dictationVisit.ts
// The visit for a note that voice dictation saves without opening the note form (its Publish
// and Save Draft buttons). Same rule as the form's visit picker (visitPicker.ts defaultVisitId):
// today's open visit if there is one, else no visit.
//
// The visits are read from this phone's own table right before the note is written, so the
// note only ever points at a visit row that exists locally, including one made offline that
// hasn't uploaded yet (notes upload after visits, uploadRoutes.ts). Pure apart from the read
// it is given; tested in __tests__/dictationVisit.test.ts.
import { encountersFromSyncRows } from './visitsLogic';
import { defaultVisitId } from './visitPicker';

type SyncRow = Record<string, unknown>;

/**
 * The visit id to save with a dictated note, or null for none. `readVisitRows` returns the
 * patient's local patient_encounters rows; if it fails the note is saved without a visit
 * rather than not at all.
 */
export async function dictationVisitId(
  readVisitRows: () => Promise<readonly SyncRow[] | undefined>,
  now: Date,
): Promise<string | null> {
  let rows: readonly SyncRow[] | undefined;
  try {
    rows = await readVisitRows();
  } catch (err) {
    console.warn("[dictationVisit] couldn't read the visits on this phone:", err);
    return null;
  }
  return defaultVisitId(encountersFromSyncRows(rows), now);
}
