import { mergeChartPhotos, stillPending, type ChartPhoto } from '../chartPhotos';

const at = (iso: string) => new Date(iso);
const synced: ChartPhoto[] = [
  { id: 'm3', url: 'prod/patient-media/p/3.jpg', uploadedAt: at('2026-11-03T10:00:00Z') },
  { id: 'm2', url: 'prod/patient-media/p/2.jpg', uploadedAt: at('2026-11-02T10:00:00Z') },
  { id: 'm1', url: 'prod/patient-media/p/1.jpg', uploadedAt: at('2026-11-01T10:00:00Z') },
];

describe('mergeChartPhotos', () => {
  it('keeps every synced photo when one was just uploaded (ST-8)', () => {
    const uploaded = { id: 'm4', url: 'prod/patient-media/p/4.jpg', uploadedAt: at('2026-11-04T10:00:00Z') };
    const shown = mergeChartPhotos(synced, [uploaded]);
    expect(shown.map(p => p.id)).toEqual(['m4', 'm3', 'm2', 'm1']);
  });

  it('lists an uploaded photo once its row has synced (matched by id or by path)', () => {
    const byId = { id: 'm3', url: 'other', uploadedAt: at('2026-11-03T10:00:00Z') };
    const byPath = { url: 'prod/patient-media/p/2.jpg', uploadedAt: at('2026-11-05T10:00:00Z') };
    expect(mergeChartPhotos(synced, [byId, byPath])).toHaveLength(3);
  });

  it('puts several uploads newest first, ahead of the synced list', () => {
    const a = { url: 'a', uploadedAt: at('2026-11-04T10:00:00Z') };
    const b = { url: 'b', uploadedAt: at('2026-11-05T10:00:00Z') };
    expect(mergeChartPhotos(synced, [a, b]).map(p => p.url).slice(0, 2)).toEqual(['b', 'a']);
  });

  it('shows uploads even before anything has synced', () => {
    const a = { url: 'a', uploadedAt: at('2026-11-04T10:00:00Z') };
    expect(mergeChartPhotos([], [a])).toEqual([a]);
  });
});

describe('stillPending', () => {
  it('drops the uploads the sync has brought back', () => {
    const waiting = { url: 'new', uploadedAt: at('2026-11-04T10:00:00Z') };
    const back = { id: 'm1', url: 'x', uploadedAt: at('2026-11-04T10:00:00Z') };
    expect(stillPending([waiting, back], synced)).toEqual([waiting]);
  });
});
