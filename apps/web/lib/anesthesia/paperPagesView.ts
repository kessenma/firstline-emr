// lib/anesthesia/paperPagesView.ts
// The paper pages of one case, as the web chart shows them (plan D12): which of the chart's
// photos belong to the case, in the order they were added, and what each one says about when.
// A paper page is a chart photo with the source `anesthesia_paper` that names its case. It is a
// picture: nothing is read out of it. Pure. A page is sent by the chart's own sender
// (components/patient-chart/media-gallery/chartPhotoCapture.ts), which no file but the two senders may do.
import { PAPER_PAGE_SOURCE, dayAndClock, toMs } from "@firstline/shared/anesthesia";

/** A chart photo as far as this file reads it (PatientPhoto of the chart's context). */
export interface ChartPhoto {
  id: string;
  url: string;
  uploadedAt: Date | string;
  contentType?: string | null;
  source?: string | null;
  caseId?: string | null;
}

export const PAPER_PAGES_TITLE = "Paper pages";
export const NO_PAPER_PAGE = "No paper page is attached to this case.";
/** What a demo visitor reads where the button would be: uploads are switched off on a demo. */
export const PAPER_PAGES_DEMO_LINE = "Paper pages cannot be added on the demo: no file is uploaded here.";
export const PAPER_PAGES_NOTE = "Photos of a paper record, kept with the chart's photos. Nothing is read out of a picture.";

const when = (p: ChartPhoto): string => (p.uploadedAt instanceof Date ? p.uploadedAt.toISOString() : String(p.uploadedAt));

/** The photos that are paper pages of this case, oldest first. Any other photo is left out. */
export function paperPagesOf<T extends ChartPhoto>(photos: readonly T[] | null | undefined, caseId: string): T[] {
  return (photos ?? [])
    .filter((p) => p.source === PAPER_PAGE_SOURCE && p.caseId === caseId)
    .map((p, i) => ({ p, i, ms: toMs(when(p)) ?? 0 }))
    .sort((a, b) => a.ms - b.ms || a.i - b.i)
    .map((x) => x.p);
}

/** "Added 29 Dec 2026 14:05", and that it was after the signature when it was. */
export function paperPageLine(page: ChartPhoto, signedAt: string | null | undefined): string {
  const added = `Added ${dayAndClock(when(page))}`;
  const signed = toMs(signedAt);
  const at = toMs(when(page));
  return signed !== null && at !== null && at > signed ? `${added}, after the record was signed` : added;
}

/** On the printed page: "Paper pages: 2, kept in the chart". Null when the case has none. */
export function paperPagesPrintLine(count: number): string | null {
  return count > 0 ? `${PAPER_PAGES_TITLE}: ${count}, kept in the chart` : null;
}

export const isPdfPage = (page: Pick<ChartPhoto, "contentType">): boolean => page.contentType === "application/pdf";
