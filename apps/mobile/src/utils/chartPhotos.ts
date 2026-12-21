// apps/mobile/src/utils/chartPhotos.ts
// The chart's photo list: the synced patient_media rows plus the photos this phone has just
// uploaded and the sync hasn't brought back yet.
//
// Before (edge audit ST-8), one upload put that photo into a local list that then REPLACED
// the synced list for as long as the chart stayed open: a patient with five photos showed
// only the new one until the chart was reopened.

export interface ChartPhoto {
  /** The patient_media id (the upload's answer carries it as `mediaId`). */
  id?: string;
  /** Storage path, the same value the synced row's `url` holds. */
  url: string;
  uploadedAt: Date;
  caption?: string;
  type?: 'image' | 'video' | 'pdf';
}

function sameRow(a: ChartPhoto, b: ChartPhoto): boolean {
  return (!!a.id && a.id === b.id) || a.url === b.url;
}

/** Uploaded photos the synced list doesn't have yet. */
export function stillPending(pending: readonly ChartPhoto[], synced: readonly ChartPhoto[]): ChartPhoto[] {
  return pending.filter(p => !synced.some(s => sameRow(p, s)));
}

/**
 * What the chart shows: photos still waiting for the sync first (newest first), then the
 * synced list as it comes (the query orders it newest first). A photo is never listed twice.
 */
export function mergeChartPhotos(
  synced: readonly ChartPhoto[],
  pending: readonly ChartPhoto[],
): ChartPhoto[] {
  const waiting = stillPending(pending, synced).sort(
    (a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime(),
  );
  return waiting.length === 0 ? [...synced] : [...waiting, ...synced];
}
